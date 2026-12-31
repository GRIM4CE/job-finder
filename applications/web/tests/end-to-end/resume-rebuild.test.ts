import { expect, type Locator, type Page } from "@playwright/test";
import { storeBank } from "./card-tags-screen.ts";
import {
  ALL_OF_THE_ALLOWANCE,
  seedModelSpend,
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import {
  addressOf,
  resumeCard,
  seedFullJob,
  statusOf,
} from "./job-page-screen.ts";
import {
  addResume,
  blockSaves,
  BUILDING,
  DESCRIPTION,
  PRESS_FAILED,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
} from "./resumes.ts";
import { RED } from "./score-screen.ts";
import {
  cards,
  expectNoSidewaysScroll,
  jobTab,
  LAPTOP,
  openFirstJob,
  PHONE,
  runWorkerUntilIdle,
  slowDownSaves,
  startSignedIn,
} from "./screen-actions.ts";

const COULD_NOT_BUILD = "The resume could not be built";
const NO_ANSWER = "The AI did not answer.";
const SKIPPED = "Resume skipped";
const BUDGET_USED_UP = "The model budget is used up for now.";
// The control color, of the focus ring.
const CONTROL_COLOR = "rgb(32, 38, 43)";
const SAVED_BEFORE = "You saved this job before the app built resumes.";
const LINE = "Cut page weight by 40% by splitting bundles.";

// A saved job with no build, and a bank to build from.
function seedSavedJob(): number {
  seedProfileVersion();
  storeBank();
  return seedFullJob({ description: DESCRIPTION }).id;
}

// A saved job whose only build ended without a resume.
async function seedUnbuiltJob(
  state: "failed" | "over_budget",
): Promise<number> {
  const id = seedSavedJob();
  await withDatabaseWhile(async (database) => {
    const savedJobId = savedJobIdOf(database, id);
    await addResume(database, { savedJobId, state, lastError: NO_ANSWER });
  });
  return id;
}

async function openSaved(page: Page): Promise<Locator> {
  await startSignedIn(page);
  await page.goto("/?view=saved");
  return cards(page).first();
}

async function expectStrip(
  card: Locator,
  title: string,
  reason: string,
): Promise<void> {
  await expect(card.getByText(title, { exact: true })).toBeVisible();
  await expect(card.getByText(reason, { exact: true })).toBeVisible();
}

test.describe(`a build that failed or was skipped at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is built again from its card on Saved, and moves the job to Reviewing @smoke", async ({
    page,
  }) => {
    const id = await seedUnbuiltJob("failed");
    const card = await openSaved(page);
    await expectStrip(card, COULD_NOT_BUILD, NO_ANSWER);
    const rebuild = card.getByRole("button", { name: "Rebuild" });
    // Empty, so nothing is read out until the press.
    const status = card.getByRole("status");
    await expect(status).toHaveText("");
    const statusLine = await status.elementHandle();
    await slowDownSaves(page);

    await rebuild.click();

    await expect(rebuild).toBeDisabled();
    await expect(rebuild).toHaveAccessibleName("Rebuild");
    await expect(status).toHaveText(BUILDING);
    // Seen and said by one element, the same one all along.
    await expect(card.getByText(BUILDING, { exact: true })).toBeVisible();
    expect(await statusLine?.evaluate((line) => line.isConnected)).toBe(true);
    await expect(card.getByText(COULD_NOT_BUILD)).toHaveCount(0);
    await expect(rebuild).toHaveCount(0);
    await expect(
      card.getByRole("heading", { level: 2 }).getByRole("link"),
    ).toBeFocused();
    expect(addressOf(page)).toBe("/?view=saved");
    expect(statusOf(id)).toBe("saved");

    await runWorkerUntilIdle();

    expect(statusOf(id)).toBe("reviewing");
    await page.goto("/?view=reviewing");
    // A card with no build to start has no line to read out.
    await expect(cards(page).first()).toBeVisible();
    await expect(cards(page).first().getByRole("status")).toHaveCount(0);
    await openFirstJob(page);
    await jobTab(page, "Resume").click();
    await expect(
      resumeCard(page).getByText(LINE, { exact: true }),
    ).toBeVisible();
  });

  test("keeps the strip after a press that cannot reach the server, and builds on the next @smoke", async ({
    page,
  }) => {
    await seedUnbuiltJob("failed");
    const card = await openSaved(page);
    const unblock = await blockSaves(page);

    await card.getByRole("button", { name: "Rebuild" }).click();

    const again = card.getByRole("button", { name: PRESS_FAILED });
    await expect(again).toBeEnabled();
    await expect(again).toBeFocused();
    await expect(again).toHaveCSS("border-top-color", RED);
    await expect(again).toHaveCSS("color", RED);
    await expectStrip(card, COULD_NOT_BUILD, NO_ANSWER);
    await expect(card.getByRole("status")).toHaveText("");

    await again.click();
    await expect(again).toBeEnabled();
    await page.reload();
    await expect(card.getByRole("button", { name: "Rebuild" })).toBeVisible();

    await card.getByRole("button", { name: "Rebuild" }).click();
    await expect(again).toBeVisible();
    await unblock();
    await again.click();

    await expect(card.getByText(BUILDING, { exact: true })).toBeVisible();
    await expect(again).toHaveCount(0);
  });
});

test.describe(`a build that failed or was skipped at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("is built past the used budget with Build anyway on the Resume tab @smoke", async ({
    page,
  }) => {
    await seedUnbuiltJob("over_budget");
    seedModelSpend(ALL_OF_THE_ALLOWANCE, 1);
    const listed = await openSaved(page);
    await expectStrip(listed, SKIPPED, BUDGET_USED_UP);
    await expect(
      listed.getByRole("button", { name: "Build anyway" }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page, PHONE.width);
    await openFirstJob(page);
    await jobTab(page, "Resume").click();
    const card = resumeCard(page);
    await expectStrip(card, SKIPPED, BUDGET_USED_UP);
    await expect(card.getByRole("status")).toHaveText(`${SKIPPED}.`);

    await card.getByRole("button", { name: "Build anyway" }).press("Enter");

    await expect(card.getByRole("status")).toHaveText(BUILDING);
    const heading = card.getByRole("heading", { level: 2, name: "Resume" });
    await expect(heading).toBeFocused();
    await expect(heading).toHaveCSS("outline-style", "solid");
    await expect(heading).toHaveCSS("outline-width", "2px");
    await expect(heading).toHaveCSS("outline-color", CONTROL_COLOR);

    await runWorkerUntilIdle();

    await expect(card.getByRole("link", { name: "View resume" })).toBeVisible({
      timeout: REFRESH_WAIT_MILLISECONDS,
    });
    await expect(card.getByText(SKIPPED)).toHaveCount(0);
  });

  for (const { button, words, status, tag, seed } of [
    {
      button: "Build resume",
      words: SAVED_BEFORE,
      status: "",
      tag: "",
      seed: seedSavedJob,
    },
    {
      button: "Rebuild",
      words: COULD_NOT_BUILD,
      status: `${COULD_NOT_BUILD}.`,
      tag: " @smoke",
      seed: () => seedUnbuiltJob("failed"),
    },
    {
      button: "Build anyway",
      words: SKIPPED,
      status: `${SKIPPED}.`,
      tag: "",
      seed: () => seedUnbuiltJob("over_budget"),
    },
  ]) {
    test(`turns the tab's filled ${button} into the outline button after a press that fails${tag}`, async ({
      page,
    }) => {
      await seed();
      await openSaved(page);
      await openFirstJob(page);
      await jobTab(page, "Resume").click();
      const card = resumeCard(page);
      await expect(card.getByRole("status").first()).toHaveText(status);
      await blockSaves(page);

      await card.getByRole("button", { name: button }).click();

      const again = card.getByRole("button", { name: PRESS_FAILED });
      await expect(again).toBeFocused();
      await expect(again).toHaveCSS("border-top-color", RED);
      await expect(again).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(card.getByText(words, { exact: true })).toBeVisible();
    });
  }
});
