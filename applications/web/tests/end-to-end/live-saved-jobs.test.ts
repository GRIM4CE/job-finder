import { setTimeout as delay } from "node:timers/promises";
import { expect, type Page } from "@playwright/test";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test } from "./database-state.ts";
import { countOpenStreams, watchStreams } from "./live-streams.ts";
import { seedReadJob } from "./read-job-state.ts";
import { BUILDING, DESCRIPTION } from "./resumes.ts";
import {
  cards,
  expectSamePage,
  forgetSession,
  LAPTOP,
  markPage,
  moveSavedJob,
  runWorkerUntilIdle,
  saveCard,
  seedJobWithStatus,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

const LIVE_UPDATES = "/live-updates";
// A connection the browser gave up on is opened again after 5 seconds.
const RECONNECT_WAIT_MILLISECONDS = 15_000;
// Long enough for a change to reach a page that is still listening.
const QUIET_MILLISECONDS = 1500;
const BAD_GATEWAY = 502;
const TEMPORARY_REDIRECT = 307;
const ANSWER_WAIT_MILLISECONDS = 5000;

test.use({ viewport: LAPTOP });

function titles(page: Page) {
  return cards(page).getByRole("heading", { level: 2 });
}

function sectionLink(page: Page, nameAndCount: string) {
  return sidebar(page).getByRole("link", { name: nameAndCount, exact: true });
}

async function saveForResume(page: Page, description: string): Promise<void> {
  seedProfileVersion();
  storeBank();
  seedReadJob({ key: "resume", title: "Editor Engineer", description });
  await startSignedIn(page);
  await saveCard(page);
  await page.goto("/?view=saved");
  await expect(cards(page).getByText(BUILDING)).toBeVisible();
  await markPage(page);
}

// The newer move is listed first.
async function openTwoApplied(page: Page): Promise<void> {
  seedJobWithStatus("Stays", "applied");
  seedJobWithStatus("Leaves", "applied");
  await startSignedIn(page);
  await page.goto("/?view=applied");
  await expect(titles(page)).toHaveText(["Leaves", "Stays"]);
  await markPage(page);
}

test("moves a job from Saved to Reviewing by itself once its resume is built @smoke", async ({
  page,
}) => {
  seedJobWithStatus("Built earlier", "reviewing");
  await saveForResume(page, DESCRIPTION);
  await expect(sectionLink(page, "Reviewing 1")).toBeVisible();

  await runWorkerUntilIdle();

  await expect(cards(page)).toHaveCount(0);
  await expect(sectionLink(page, "Reviewing 2")).toBeVisible();
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expectSamePage(page);
});

test("shows by itself why a resume could not be built, with Rebuild", async ({
  page,
}) => {
  await saveForResume(page, "We build things.");

  await runWorkerUntilIdle();

  const card = cards(page);
  await expect(
    card.getByText("The resume could not be built", { exact: true }),
  ).toBeVisible();
  await expect(
    card.getByText("The posting is too short to read.", { exact: true }),
  ).toBeVisible();
  await expect(card.getByRole("button", { name: "Rebuild" })).toBeVisible();
  await expect(card.getByText(BUILDING)).toHaveCount(0);
  await expectSamePage(page);
});

test("takes a card off Applied by itself when another process changes its status", async ({
  page,
}) => {
  await openTwoApplied(page);

  moveSavedJob("Leaves", "rejected");

  await expect(titles(page)).toHaveText(["Stays"]);
  await expect(sectionLink(page, "Closed 1")).toBeVisible();
  await expectSamePage(page);
});

test("stays as it is while the stream answers 502, and catches up once it answers again", async ({
  page,
}) => {
  let isAway = true;
  let refusalCount = 0;
  await page.route(
    (url) => url.pathname === LIVE_UPDATES,
    async (route) => {
      if (!isAway) {
        await route.fallback();
        return;
      }
      refusalCount += 1;
      await route.fulfill({ status: BAD_GATEWAY, body: "Bad gateway" });
    },
  );
  await openTwoApplied(page);
  await expect.poll(() => refusalCount).toBeGreaterThan(0);

  moveSavedJob("Leaves", "rejected");

  // Refused again since the change, so the page has heard nothing of it.
  const countAtChange = refusalCount;
  await expect
    .poll(() => refusalCount, { timeout: RECONNECT_WAIT_MILLISECONDS })
    .toBeGreaterThan(countAtChange);
  await expect(titles(page)).toHaveText(["Leaves", "Stays"]);
  await expectSamePage(page);

  isAway = false;

  await expect(titles(page)).toHaveText(["Stays"], {
    timeout: RECONNECT_WAIT_MILLISECONDS,
  });
  await expectSamePage(page);
});

async function turnPage(page: Page, state: "hidden" | "visible") {
  await page.evaluate((visibility) => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);
}

test("holds no connection while hidden, and shows what changed once visible again", async ({
  page,
}) => {
  await watchStreams(page);
  await openTwoApplied(page);
  await expect.poll(() => countOpenStreams(page)).toBe(1);

  await turnPage(page, "hidden");

  expect(await countOpenStreams(page)).toBe(0);
  moveSavedJob("Leaves", "rejected");
  await delay(QUIET_MILLISECONDS);
  await expect(titles(page)).toHaveText(["Leaves", "Stays"]);
  expect(await countOpenStreams(page)).toBe(0);

  await turnPage(page, "visible");

  await expect(titles(page)).toHaveText(["Stays"]);
  await expect.poll(() => countOpenStreams(page)).toBe(1);
  await expectSamePage(page);
});

test("gives no event stream to a browser with no session @smoke", async ({
  page,
}) => {
  await startSignedIn(page);
  await forgetSession(page);

  const response = await page.request.get(LIVE_UPDATES, {
    maxRedirects: 0,
    timeout: ANSWER_WAIT_MILLISECONDS,
  });

  expect(response.status()).toBe(TEMPORARY_REDIRECT);
  expect(response.headers().location).toContain("/signin");
  expect(response.headers()["content-type"] ?? "").not.toContain(
    "text/event-stream",
  );
});
