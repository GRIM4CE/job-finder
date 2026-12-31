import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import { buildByWorker, DESCRIPTION, seedBuiltJob } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const DOWNLOAD = "Download PDF";
const FILE_NAME = "Sample-Person-Resume.pdf";
const CONTENT = {
  header: { name: "Sample Person", links: [] },
  jobs: [
    {
      heading: "Senior UI Engineer",
      dates: null,
      lines: [{ bankBulletId: 1, text: "Cut page weight by 40%." }],
    },
  ],
  projects: [],
};
// The card's padding, at most.
const CARD_EDGE = 32;

function downloadLink(page: Page): Locator {
  return resumeCard(page).getByRole("link", { name: DOWNLOAD });
}

const middleOf = (box: { y: number; height: number }) => box.y + box.height / 2;

const addressOfPdf = (postingId: number) =>
  `/jobs/${String(postingId)}/resume-pdf`;

// A saved job with the resume the worker builds. Returns the posting's id.
async function seedWorkerBuiltJob(): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  return id;
}

test("Download PDF on the Resume tab gives the built resume's file @smoke", async ({
  page,
}) => {
  const id = await seedWorkerBuiltJob();
  await openJob(page, id, "?tab=resume");

  const downloading = page.waitForEvent("download");
  await downloadLink(page).click();
  const download = await downloading;

  expect(download.suggestedFilename()).toBe(FILE_NAME);
  const file = await readFile(await download.path());
  expect(file.toString("latin1", 0, 4)).toBe("%PDF");
  const response = await page.request.get(addressOfPdf(id));
  expect(response.headers()).toMatchObject({
    "content-type": "application/pdf",
    "cache-control": "no-store",
    "content-disposition": `attachment; filename="${FILE_NAME}"`,
  });
  expect(await response.body()).toEqual(file);
});

test("without a session the PDF's address gives no file and leads to sign in @smoke", async ({
  page,
  browser,
}) => {
  const id = await seedBuiltJob(CONTENT);
  await startSignedIn(page);
  const context = await browser.newContext();
  try {
    const response = await context.request.get(addressOfPdf(id), {
      maxRedirects: 0,
    });

    expect(response.headers().location).toBe("/signin");
    expect(await response.text()).not.toContain("%PDF");
    const visitor = await context.newPage();
    await visitor.goto(addressOfPdf(id));
    expect(pathOf(visitor)).toBe("/signin");
  } finally {
    await context.close();
  }
});

test.describe(`downloading a resume at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("has Download PDF at the right of the Resume card's heading", async ({
    page,
  }) => {
    await openJob(page, await seedBuiltJob(CONTENT), "?tab=resume");
    const card = resumeCard(page);

    const heading = await boxOf(card.getByRole("heading", { name: "Resume" }));
    const link = await boxOf(downloadLink(page));
    const edges = await boxOf(card);

    await expect(downloadLink(page)).toHaveCount(1);
    expect(link.y).toBeLessThan(heading.y + heading.height);
    expect(link.y + link.height).toBeGreaterThan(heading.y);
    expect(link.x).toBeGreaterThan(heading.x + heading.width);
    const fromTheRight = edges.x + edges.width - (link.x + link.width);
    expect(fromTheRight).toBeGreaterThanOrEqual(0);
    expect(fromTheRight).toBeLessThanOrEqual(CARD_EDGE);
    expect(Math.abs(middleOf(link) - middleOf(heading))).toBeLessThanOrEqual(1);

    // The same card without the button, to the pixel.
    const name = card.getByText(CONTENT.header.name, { exact: true });
    const sheetTop = (await boxOf(name)).y;
    withDatabase((database) => {
      database.exec("UPDATE resume SET page_count = NULL, pdf = NULL");
    });
    await page.reload();
    await expect(downloadLink(page)).toHaveCount(0);

    const without = await boxOf(card.getByRole("heading", { name: "Resume" }));
    expect(without.y).toBe(heading.y);
    expect((await boxOf(name)).y).toBe(sheetTop);
  });
});

test.describe(`downloading a resume at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("has Download PDF beside View resume, and not on the resume alone", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume");
    const view = resumeCard(page).getByRole("link", { name: "View resume" });

    const viewBox = await boxOf(view);
    const link = await boxOf(downloadLink(page));

    await expect(downloadLink(page)).toHaveCount(1);
    expect(link.y).toBe(viewBox.y);
    expect(link.x).toBeGreaterThan(viewBox.x + viewBox.width);
    await expectNoSidewaysScroll(page, PHONE.width);

    await view.click();

    await expect(view).toBeHidden();
    await expect(downloadLink(page)).toHaveCount(0);
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`a resume with no PDF at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("has no Download PDF", async ({ page }) => {
      const id = await seedBuiltJob(CONTENT, { isBuiltBeforePdf: true });

      await openJob(page, id, "?tab=resume");

      await expect(
        resumeCard(page).getByRole("heading", { name: "Resume" }),
      ).toBeVisible();
      await expect(downloadLink(page)).toHaveCount(0);
      expect((await page.request.get(addressOfPdf(id))).status()).toBe(404);
    });
  });
}
