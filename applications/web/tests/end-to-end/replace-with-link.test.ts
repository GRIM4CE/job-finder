import { expect, type Page } from "@playwright/test";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import {
  posting,
  seedPostingToRead,
  test,
  withDatabase,
} from "./database-state.ts";
import { addSighting } from "./failed-reads.ts";
import { countOpenStreams, watchStreams } from "./live-streams.ts";
import { openJob, seedFullJob, TITLE } from "./job-page-screen.ts";
import {
  failLink,
  fillReplacement,
  linkField,
  pressRead,
  readButton,
  readingButton,
  REFUSED_LINK,
  REPLACE_TITLE,
  replaceCard,
  replaceSave,
  topCard,
} from "./replace-posting.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSamePage,
  field,
  LAPTOP,
  markPage,
  PHONE,
  pressFromOrigin,
  runWorker,
  runWorkerUntilIdle,
} from "./screen-actions.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const PAGES = "https://www.linkedin.com/jobs/view";
const LINK = `${PAGES}/9000000001/`;
const NO_DESCRIPTION_LINK = `${PAGES}/9000000102/`;
const LINK_TITLE = "Design Engineer, Design Systems";
const LINK_COMPANY = "Northwind Labs";
const OWN_COMPANY = "Harborlight";
const OWN_SCORE = "86";
const FAILED_LINE =
  "That link could not be read. Add the title and description.";
const NO_DESCRIPTION_LINE =
  "That page had no description. Add the title and description.";
const NOT_A_LINK_LINE = "Enter a link that starts with https://.";
// Long enough for a request that nothing called for to show.
const QUIET_MILLISECONDS = 4500;
const CONTROL_HEIGHT = 32;
const CONTROL_GAP = 8;
const LEAST_BUTTON_WIDTH = 88;
const CONTROL_COLOR = "rgb(32, 38, 43)";

function seedMatch(): number {
  return seedFullJob({ isSaved: false }).id;
}

async function openReplacePage(page: Page, id: number): Promise<void> {
  await openJob(page, id);
  await page.goto(`/jobs/${String(id)}/replace`);
}

// The line under the link field, the first of the card's two.
function linkLine(page: Page) {
  return replaceCard(page).getByRole("status").first();
}

function storedRow(id: number) {
  return withDatabase((database) => findOwnerListing(database, id));
}

function linkReads(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT status FROM task WHERE kind = 'read_owner_listing'")
      .all(),
  );
}

// What must not move or change size while a link is read.
async function linkLineBoxes(page: Page) {
  return {
    card: await boxOf(replaceCard(page)),
    heading: await boxOf(replaceCard(page).getByRole("heading")),
    field: await boxOf(linkField(page)),
    button: await boxOf(replaceCard(page).locator('button[type="submit"]')),
  };
}

function dotsOf(page: Page) {
  return readingButton(page).locator('[aria-hidden="true"] > span');
}

// Each dot's animations: whether it runs, when it starts and how often.
async function dotAnimations(page: Page) {
  return dotsOf(page).evaluateAll((dots) =>
    dots.map((dot) =>
      dot.getAnimations().map((animation) => {
        const timing = animation.effect?.getTiming();
        return [animation.playState, timing?.delay, timing?.iterations];
      }),
    ),
  );
}

// How often the replace page is asked for while nothing is done on the screen.
async function requestsWhileQuiet(page: Page): Promise<number> {
  let requests = 0;
  const count = (request: { url: () => string }) => {
    requests += new URL(request.url()).pathname.endsWith("/replace") ? 1 : 0;
  };
  page.on("request", count);
  await page.waitForTimeout(QUIET_MILLISECONDS);
  page.off("request", count);
  return requests;
}

test.describe("replacing a posting with a link", () => {
  test.use({ viewport: LAPTOP });

  test("reads the link while the page waits, then shows the job with the linked page's title, company and link, and after the worker its new score @smoke", async ({
    page,
  }) => {
    const id = seedMatch();
    // Queued before the link, and read after it.
    seedPostingToRead(
      posting({
        key: "older",
        url: "https://builtin.com/job/frontend-developer/9100005",
      }),
    );
    await openReplacePage(page, id);
    await expect(field(page, "Title")).toHaveCount(0);
    await expect(linkField(page)).toHaveValue("");

    await pressRead(page, `  ${LINK} `);

    await expect(readingButton(page)).toBeDisabled();
    await expect(linkField(page)).toHaveValue(LINK);
    await expect(linkField(page)).not.toBeEditable();
    await expect(field(page, "Title")).toHaveCount(0);
    expect(await requestsWhileQuiet(page)).toBe(0);
    await markPage(page);

    // The mail check, then the link.
    await runWorker();
    await runWorker();

    await expect(page).toHaveURL(`/jobs/${String(id)}`);
    await expectSamePage(page);
    const header = topCard(page, LINK_TITLE);
    await expect(header.getByText(LINK_COMPANY)).toBeVisible();
    await expect(header.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(
      header.getByRole("link", { name: "Posting link" }),
    ).toHaveAttribute("href", LINK);
    // The job's page stands in place of the replace page.
    await page.goBack();
    await expect(page).not.toHaveURL(/\/replace/);

    await runWorkerUntilIdle();
    await page.goto(`/jobs/${String(id)}`);
    await expect(badgeOf(topCard(page, LINK_TITLE))).toHaveText("88");
    await page.goto("/");
    await expect(
      cardOf(page, LINK_TITLE).getByRole("link", { name: "Posting link" }),
    ).toHaveAttribute("href", LINK);
  });

  test("a page with no description says so without a reload, and the form under it saves and keeps the link as the posting link", async ({
    page,
  }) => {
    const id = seedMatch();
    await openReplacePage(page, id);
    await pressRead(page, NO_DESCRIPTION_LINK);
    await expect(readingButton(page)).toBeDisabled();
    await markPage(page);

    await runWorkerUntilIdle();

    await expect(linkLine(page)).toHaveText(NO_DESCRIPTION_LINE);
    await expectSamePage(page);
    await expect(linkField(page)).toHaveValue(NO_DESCRIPTION_LINK);
    await expect(linkField(page)).toBeEditable();
    await expect(readButton(page)).toBeEnabled();
    await expect(field(page, "Title")).toHaveValue(TITLE);
    await expect(field(page, "Company")).toHaveValue(OWN_COMPANY);
    await expect(field(page, "Description")).toHaveValue("");

    await fillReplacement(page, { description: "Build the editor." });
    await replaceSave(page).click();

    await expect(page).toHaveURL(`/jobs/${String(id)}`);
    expect(storedRow(id)).toMatchObject({
      read_status: "typed",
      url: NO_DESCRIPTION_LINK,
      description: "Build the editor.",
    });
    await expect(
      topCard(page, TITLE).getByRole("link", { name: "Posting link" }),
    ).toHaveAttribute("href", NO_DESCRIPTION_LINK);
  });

  test("a link its site refuses says it could not be read, keeps the link and the score, and the page stops asking", async ({
    page,
  }) => {
    const id = seedMatch();
    await openReplacePage(page, id);

    await failLink(page);

    await expect(linkLine(page)).toHaveText(FAILED_LINE);
    await expect(linkField(page)).toHaveValue(REFUSED_LINK);
    await expect(field(page, "Title")).toHaveValue(TITLE);
    await expect(badgeOf(topCard(page, TITLE))).toHaveText(OWN_SCORE);
    await expect(replaceCard(page)).not.toContainText("503");
    expect(await requestsWhileQuiet(page)).toBe(0);
  });

  test("listens for changes only while a link is being read", async ({
    page,
  }) => {
    const id = seedMatch();
    await watchStreams(page);
    await openReplacePage(page, id);
    // The page's effects have run once its scripts are in.
    await page.waitForLoadState("networkidle");
    expect(await countOpenStreams(page)).toBe(0);

    await pressRead(page, REFUSED_LINK);

    await expect(readingButton(page)).toBeDisabled();
    await expect.poll(() => countOpenStreams(page)).toBe(1);

    await runWorkerUntilIdle();

    await expect(linkLine(page)).toHaveText(FAILED_LINE);
    await expect.poll(() => countOpenStreams(page)).toBe(0);
  });

  test("an http address is refused on the page and nothing is queued", async ({
    page,
  }) => {
    const id = seedMatch();
    await openReplacePage(page, id);
    const typed = "http://careers.example.com/jobs/7";

    await pressRead(page, typed);

    await expect(linkLine(page)).toHaveText(NOT_A_LINK_LINE);
    await expect(linkField(page)).toHaveValue(typed);
    await expect(linkField(page)).toHaveAttribute("aria-invalid", "true");
    await expect(linkField(page)).toBeFocused();
    await expect(readButton(page)).toBeEnabled();
    expect(storedRow(id)).toBeUndefined();
    expect(linkReads()).toEqual([]);
  });

  test("leaving during a read stops the asking, the page opened again shows the state, and one opened after the read stays", async ({
    page,
  }) => {
    const id = seedMatch();
    await openReplacePage(page, id);
    await pressRead(page, LINK);
    await expect(readingButton(page)).toBeDisabled();

    await page.getByRole("main").getByRole("link", { name: "Search" }).click();
    await expect(page).toHaveURL("/?view=new");
    expect(await requestsWhileQuiet(page)).toBe(0);
    await page.goto(`/jobs/${String(id)}/replace`);
    await expect(readingButton(page)).toBeDisabled();
    await expect(linkField(page)).toHaveValue(LINK);

    await page.goto("/");
    await runWorkerUntilIdle();
    await page.goto(`/jobs/${String(id)}/replace`);

    await expect(linkField(page)).toHaveValue(LINK);
    await expect(readButton(page)).toBeEnabled();
    await expect(field(page, "Title")).toHaveCount(0);
    expect(await requestsWhileQuiet(page)).toBe(0);
    await expect(page).toHaveURL(`/jobs/${String(id)}/replace`);
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`Read sends nothing for ${name} @smoke`, async ({ page }) => {
      const id = seedMatch();
      await openReplacePage(page, id);

      const answered = await pressFromOrigin(page, origin, () =>
        pressRead(page, LINK),
      );

      expect(answered).toBe(status);
      expect(storedRow(id)).toBeUndefined();
      expect(linkReads()).toEqual([]);
    });
  }
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the link field at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("has the one title, and shares one line with Read that fills the card, with no sideways scroll", async ({
      page,
    }) => {
      const id = seedMatch();
      addSighting(id, "linkedin_alert");
      await openReplacePage(page, id);

      const replace = replaceCard(page);
      await expect(replace.getByRole("heading")).toHaveText([REPLACE_TITLE]);
      await expect(replace.getByText("Link to the posting")).toHaveCount(0);
      await expect(replace.getByText("Found on")).toHaveCount(0);
      await expect(replace.getByText("LinkedIn")).toHaveCount(0);
      await expect(linkField(page)).toHaveCSS("border-top-width", "1px");
      await expect(readButton(page)).toHaveCSS(
        "background-color",
        CONTROL_COLOR,
      );

      const { card, heading, field: input, button } = await linkLineBoxes(page);
      const inset = heading.x - card.x;

      expect(input.height).toBe(CONTROL_HEIGHT);
      expect(button.height).toBe(CONTROL_HEIGHT);
      expect(button.y).toBe(input.y);
      expect(input.x).toBeCloseTo(heading.x, 0);
      expect(button.x - (input.x + input.width)).toBeCloseTo(CONTROL_GAP, 0);
      expect(button.x + button.width).toBeCloseTo(
        card.x + card.width - inset,
        0,
      );
      expect(button.width).toBeGreaterThanOrEqual(LEAST_BUTTON_WIDTH);
      expect(input.width).toBeGreaterThan(card.width / 2);
      await expectNoSidewaysScroll(page, viewport.width);
    });

    test("says Reading with dots lit in turn, still with reduced motion, and moves nothing", async ({
      page,
    }) => {
      const id = seedMatch();
      await openReplacePage(page, id);
      const before = await linkLineBoxes(page);

      await pressRead(page, LINK);

      await expect(readingButton(page)).toBeDisabled();
      await expect(dotsOf(page)).toHaveText([".", ".", "."]);
      expect(await linkLineBoxes(page)).toEqual(before);
      expect(await dotAnimations(page)).toEqual([
        [["running", 0, Infinity]],
        [["running", 200, Infinity]],
        [["running", 400, Infinity]],
      ]);

      await page.emulateMedia({ reducedMotion: "reduce" });

      expect(await dotAnimations(page)).toEqual([[], [], []]);
      for (const dot of await dotsOf(page).all()) {
        await expect(dot).toBeVisible();
        await expect(dot).toHaveCSS("opacity", "1");
      }
      expect(await linkLineBoxes(page)).toEqual(before);
    });
  });
}
