// The result lines under the summary of a built resume.
import { expect, type Locator, type Page } from "@playwright/test";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { storeBank } from "./card-tags-screen.ts";
import {
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import { openJob, seedFullJob, sheetContentOf } from "./job-page-screen.ts";
import {
  addResume,
  buildByWorker,
  commentOf,
  DESCRIPTION,
  downloadedFile,
  savedJobIdOf,
  sheetSectionOf as sectionOf,
  unspaced,
} from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";

// The fixture's bank and this posting, which asks for React as Critical, give
// these.
const PARAGRAPH =
  "Senior Frontend Engineer with 12 years of shipping web products, lately in React and TypeScript. Builds the components other teams start from, mentors the engineers on a small team and keeps page weight low as a product grows.";
const RESULT_LINES = [
  "Doubled conversion on the song page and raised its performance by cutting page weight 40%.",
  "Led a team of four to replace the agent portal at Keystone Realty.",
];
// Asks nothing about speed, so the page leaves off the page weight bullet, which
// the fixture's strongest fitting line stands on.
const NO_SPEED_DESCRIPTION = DESCRIPTION.split("\n")
  .filter((line) => !line.includes("editor fast"))
  .join("\n");
const PAGE_WEIGHT_BULLET = "Cut page weight by 40% by splitting bundles.";
// In the PDF's points: the sheet's text width, and how much further in than a
// job's bullet a result line starts.
const TEXT_WIDTH = 468;
const PAGE_INDENT = 15;
// 1.4rem, on the sheet that wraps.
const PHONE_INDENT = 22.4;

const NOTE = "The summary says little about scheduling.";

const contentWith = (results: readonly string[]): ResumeContent => ({
  summary: {
    text: "UI engineer who builds screens that people read without help.",
    top: {
      fits: [],
      results: results.map((text, at) => ({ id: `proof-${String(at)}`, text })),
    },
  },
  jobs: [
    {
      heading: "Senior UI Engineer",
      dates: "March 2022 – Present",
      lines: [{ bankBulletId: 1, text: "Built the editor." }],
    },
  ],
  projects: [],
});

const paragraphOf = (page: Page) =>
  sectionOf(page, "Summary").locator("p").first();
const resultsOf = (page: Page) =>
  sectionOf(page, "Summary").getByRole("listitem");
const jobBulletOf = (page: Page) =>
  sectionOf(page, "Professional experience").getByRole("listitem").first();

async function bottomOf(locator: Locator): Promise<number> {
  const { y, height } = await boxOf(locator);
  return y + height;
}

// Both lines, under the paragraph and over the next heading, each starting
// `indent` pixels further in than a job's bullet.
async function expectResultLines(page: Page, indent: number): Promise<void> {
  const results = resultsOf(page);
  await expect(results).toHaveText(RESULT_LINES);
  await page.evaluate(() => document.fonts.ready);

  const bullet = await boxOf(jobBulletOf(page));
  const heading = await boxOf(
    sectionOf(page, "Professional experience").getByRole("heading").first(),
  );
  let above = await bottomOf(paragraphOf(page));
  for (const result of await results.all()) {
    const { x, y } = await boxOf(result);
    expect(y).toBeGreaterThanOrEqual(above);
    expect(x - bullet.x).toBeCloseTo(indent, 0);
    above = await bottomOf(result);
  }
  expect(heading.y).toBeGreaterThanOrEqual(above);
}

async function builtJob(description = DESCRIPTION): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description });
  await buildByWorker(id);
  return id;
}

// A saved job with a stored resume that a review commented on. Returns the
// posting's id.
async function storedJob(results: readonly string[]): Promise<number> {
  storeBank();
  const { id } = seedFullJob();
  await withDatabaseWhile(async (database) => {
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      grade: "B",
      content: contentWith(results),
      review: { state: "done", findings: [commentOf("weak_fit", NOTE)] },
    });
  });
  return id;
}

test.describe(`the result lines at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("stand under the summary's paragraph, further in than a job's bullets, and in the PDF @smoke", async ({
    page,
  }) => {
    await openJob(page, await builtJob(), "?tab=resume");
    await expect(paragraphOf(page)).toHaveText(PARAGRAPH);

    const { width } = await sheetContentOf(page, "Sample Person");
    await expectResultLines(page, (PAGE_INDENT * width) / TEXT_WIDTH);
    for (const result of await resultsOf(page).all()) {
      await expect(result.locator("[data-resume-line]")).not.toHaveCount(0);
    }

    const file = await downloadedFile(page);
    const { lines } = await readPdfLines(new Uint8Array(file));
    const words = lines.map(({ text }) => text).join("");
    const inOrder = [PARAGRAPH, ...RESULT_LINES, "PROFESSIONAL EXPERIENCE"];
    expect(unspaced(words)).toContain(unspaced(inOrder.join("")));
  });

  test("show a line whose bullet the page lacks, and a second one, also in the PDF @smoke", async ({
    page,
  }) => {
    await openJob(page, await builtJob(NO_SPEED_DESCRIPTION), "?tab=resume");

    await expect(resultsOf(page)).toHaveText(RESULT_LINES);
    const experience = sectionOf(page, "Professional experience");
    await expect(experience.getByRole("listitem")).not.toHaveCount(0);
    await expect(experience).not.toContainText(PAGE_WEIGHT_BULLET);

    const file = await downloadedFile(page);
    const { lines } = await readPdfLines(new Uint8Array(file));
    const words = unspaced(lines.map(({ text }) => text).join(""));
    expect(words).toContain(unspaced(RESULT_LINES.join("")));
    expect(words).not.toContain(unspaced(PAGE_WEIGHT_BULLET));
  });

  test("come before the Review box while the notes are on", async ({
    page,
  }) => {
    await openJob(page, await storedJob(RESULT_LINES), "?tab=resume&notes=on");

    const summary = sectionOf(page, "Summary");
    await expect(resultsOf(page)).toHaveText(RESULT_LINES);
    await expect(summary.getByText(NOTE)).toBeVisible();
    await expect(summary.getByRole("list").getByRole("button")).toHaveCount(0);

    const label = await boxOf(summary.getByText("Review", { exact: true }));
    expect(label.y).toBeGreaterThanOrEqual(
      await bottomOf(resultsOf(page).last()),
    );
  });

  test("are no list on a resume with none", async ({ page }) => {
    await openJob(page, await storedJob([]), "?tab=resume");

    await expect(paragraphOf(page)).toBeVisible();
    await expect(sectionOf(page, "Summary").getByRole("list")).toHaveCount(0);
  });
});

test.describe(`the result lines at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("stand under the summary's paragraph, further in, and the page does not scroll sideways", async ({
    page,
  }) => {
    await openJob(page, await builtJob(), "?tab=resume&open=resume");

    await expectResultLines(page, PHONE_INDENT);
    const { isScrolling } = await sheetContentOf(page, "Sample Person");
    expect(isScrolling).toBe(false);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
