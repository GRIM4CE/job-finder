import { expect, type Locator, type Page } from "@playwright/test";
import { addOwnerNote } from "@job-finder/database/owner-note-queries";
import { archiveResumeFeedback } from "@job-finder/database/review-archive-queries";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { test, withDatabase } from "./database-state.ts";
import { COMPANY } from "./job-page-screen.ts";
import { partLink, qualityCard } from "./quality-screen.ts";
import { seedBuiltJob } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const PART_ADDRESS = "/analytics/app-quality?part=resume-reviews";
const ARCHIVED_ADDRESS = `${PART_ADDRESS}&archived=on`;
const HEADING = "Resume reviews and your notes";
const NOTHING = "Nothing new to go through.";
const NOTE = "Two bullets for four years there looks light.";

// One built resume with a note, so that the list has an entry.
async function seedOneEntry(): Promise<void> {
  await seedBuiltJob({ jobs: [], projects: [] });
  withDatabase((database) => {
    const { id } = database.prepare("SELECT id FROM resume").get() as {
      id: number;
    };
    const whole = { about: "resume", bankBulletId: null } as const;
    addOwnerNote(database, { resumeId: id, note: NOTE, ...whole }, new Date());
  });
}

async function seedOneBatch(): Promise<void> {
  await seedOneEntry();
  withDatabase((database) => {
    archiveResumeFeedback(database, new Date());
  });
}

// How many batches are stored, and how many notes are in one.
function archived() {
  return withDatabase((database) => ({
    ...(database
      .prepare(
        `SELECT (SELECT count(*) FROM review_archive) AS batches,
                (SELECT count(archive_id) FROM owner_note) AS notes`,
      )
      .get() as { batches: number; notes: number }),
  }));
}

function listCard(page: Page): Locator {
  return qualityCard(page, HEADING);
}

function batchCard(page: Page): Locator {
  const today = shortDateText(new Date().toISOString(), serverTimeZone());
  return qualityCard(page, `Archived ${today}`);
}

function archiveAll(page: Page): Locator {
  return page.getByRole("button", { name: "Archive all", exact: true });
}

function restore(page: Page): Locator {
  return page.getByRole("button", { name: "Restore", exact: true });
}

function archivedLink(page: Page): Locator {
  return listCard(page).getByRole("link", { name: "Archived", exact: true });
}

test("Archive all empties the list, and Restore on the Archived page puts the entry back @smoke", async ({
  page,
}) => {
  await seedOneEntry();
  await startSignedIn(page);
  await page.goto(PART_ADDRESS);
  const card = listCard(page);
  await expect(archiveAll(page)).toBeVisible();
  await expect(archivedLink(page)).toHaveCount(0);

  await archiveAll(page).click();

  await expect(card.getByText(NOTHING, { exact: true })).toBeVisible();
  await expect(partLink(page, "Resume reviews 0")).toBeVisible();
  await expect(card.getByRole("button")).toHaveCount(0);

  await archivedLink(page).click();

  const batch = batchCard(page);
  await expect(batch.getByRole("heading", { level: 3 })).toHaveText([
    "Whole resume",
  ]);
  await expect(batch.locator("li li p")).toHaveText([`You: ${NOTE}`, COMPANY]);
  await expect(page.getByRole("main").getByRole("region")).toHaveCount(1);
  await expect(partLink(page, "Resume reviews 0")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByRole("link", { name: "Back to resume reviews" }),
  ).toHaveAttribute("href", PART_ADDRESS);

  await restore(page).click();

  await expect(card.getByRole("heading", { level: 3 })).toHaveText([
    "Whole resume",
  ]);
  await expect(partLink(page, "Resume reviews 1")).toBeVisible();
  await expect(archivedLink(page)).toHaveCount(0);
});

test("Archive all without a session archives nothing and ends on the sign-in screen @smoke", async ({
  page,
}) => {
  await seedOneEntry();
  await startSignedIn(page);
  await page.goto(PART_ADDRESS);
  await expect(archiveAll(page)).toBeVisible();
  await forgetSession(page);

  await archiveAll(page).click();

  await expectSignInScreen(page);
  expect(archived()).toEqual({ batches: 0, notes: 0 });
});

test("Restore without a session restores nothing and ends on the sign-in screen @smoke", async ({
  page,
}) => {
  await seedOneBatch();
  await startSignedIn(page);
  await page.goto(ARCHIVED_ADDRESS);
  await expect(restore(page)).toBeVisible();
  await forgetSession(page);

  await restore(page).click();

  await expectSignInScreen(page);
  expect(archived()).toEqual({ batches: 1, notes: 1 });
});

for (const [name, origin] of OUTSIDE_REQUESTS) {
  test(`Archive all from ${name} archives nothing @smoke`, async ({ page }) => {
    await seedOneEntry();
    await startSignedIn(page);
    await page.goto(PART_ADDRESS);

    await pressFromOrigin(page, origin, () => archiveAll(page).click());

    expect(archived()).toEqual({ batches: 0, notes: 0 });
  });

  test(`Restore from ${name} restores nothing @smoke`, async ({ page }) => {
    await seedOneBatch();
    await startSignedIn(page);
    await page.goto(ARCHIVED_ADDRESS);

    await pressFromOrigin(page, origin, () => restore(page).click());

    expect(archived()).toEqual({ batches: 1, notes: 1 });
  });
}

test("with nothing on the list and no batch there is no foot, and the Archived address shows the list", async ({
  page,
}) => {
  await startSignedIn(page);

  await page.goto(ARCHIVED_ADDRESS);

  const card = listCard(page);
  await expect(card.getByText(NOTHING, { exact: true })).toBeVisible();
  await expect(card.getByRole("link")).toHaveCount(0);
  await expect(card.getByRole("button")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Back to resume reviews" }),
  ).toHaveCount(0);
});

test.describe(`the Archived page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("has the list of parts at the left and its cards at the right", async ({
    page,
  }) => {
    await seedOneBatch();
    await startSignedIn(page);

    await page.goto(ARCHIVED_ADDRESS);

    const card = await boxOf(batchCard(page));
    const parts = await boxOf(
      page.getByRole("navigation", { name: "App quality parts" }),
    );
    expect(parts.x + parts.width).toBeLessThanOrEqual(card.x);
  });
});

test.describe(`the Archived page at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("has no sideways scroll", async ({ page }) => {
    await seedOneBatch();
    await startSignedIn(page);

    await page.goto(ARCHIVED_ADDRESS);

    await expect(batchCard(page)).toBeVisible();
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
