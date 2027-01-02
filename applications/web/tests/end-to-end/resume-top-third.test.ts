// The app's note under a resume's summary, on the must-haves at the top of the
// first page.
import { expect, type Page } from "@playwright/test";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test } from "./database-state.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import { buildByWorker, DESCRIPTION, sheetSectionOf } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";

// The box's label, then a sentence that has React among what is held.
const NOTE = /^App noteThe top third holds [^.]*: React/;

async function builtJob(): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  return id;
}

// The box is the next thing after the result lines, which stand under the
// summary's paragraph.
async function expectNoteUnderSummary(page: Page): Promise<void> {
  // The note has a list of its own, below the result lines.
  const results = sheetSectionOf(page, "Summary").locator("ul").first();
  const note = sheetSectionOf(page, "Summary").locator("ul + *");
  await expect(note).toHaveText(NOTE);
  await page.evaluate(() => document.fonts.ready);
  const above = await boxOf(results);
  expect((await boxOf(note)).y).toBeGreaterThanOrEqual(above.y + above.height);
}

test.describe(`the top third's note at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("stands under the summary and its result lines while the notes are on @smoke", async ({
    page,
  }) => {
    const id = await builtJob();
    await openJob(page, id, "?tab=resume&notes=on");

    await expectNoteUnderSummary(page);

    await page.getByRole("link", { name: "Hide notes" }).click();

    await expect(page).not.toHaveURL(/notes=on/);
    await expect(
      sheetSectionOf(page, "Summary").getByRole("listitem").first(),
    ).toBeVisible();
    await expect(resumeCard(page).getByText(/The top third/)).toHaveCount(0);
    await expect(resumeCard(page).getByText("App note")).toHaveCount(0);
  });
});

test.describe(`the top third's note at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("stands under the summary, and the page does not scroll sideways", async ({
    page,
  }) => {
    const id = await builtJob();

    await openJob(page, id, "?tab=resume&open=resume&notes=on");

    await expectNoteUnderSummary(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
