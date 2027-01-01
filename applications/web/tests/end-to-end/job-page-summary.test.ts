import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import { GRAY } from "./score-screen.ts";
import { boxOf, LAPTOP } from "./screen-actions.ts";
import {
  openJob,
  PAY,
  SECTIONS,
  seedFullJob,
  SUMMARY,
  summaryCard,
} from "./job-page-screen.ts";

const HEADINGS = ["The job", "Pay and benefits"];
const REMOVED_HEADINGS = ["What they need", "Nice to have"];

// The heading's parent holds the section: the heading and what is under it.
function sectionOf(card: Locator, heading: string): Locator {
  return card
    .getByRole("heading", { name: heading, exact: true })
    .locator("..");
}

async function expectNoSectionHeadings(card: Locator): Promise<void> {
  for (const heading of [...HEADINGS, ...REMOVED_HEADINGS]) {
    await expect(
      card.getByRole("heading", { name: heading, exact: true }),
    ).toHaveCount(0);
  }
}

async function expectOneLineSummary(page: Page): Promise<void> {
  const card = summaryCard(page);
  await expect(card.getByText(SUMMARY, { exact: true })).toBeVisible();
  await expect(card.getByText(SUMMARY, { exact: true })).not.toHaveCSS(
    "color",
    GRAY,
  );
  await expectNoSectionHeadings(card);
}

test.describe(`the summary on the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("shows The job and Pay and benefits in that order and neither of the two old headings, one item as a paragraph and three as a list", async ({
    page,
  }) => {
    const { id } = seedFullJob({ summarySections: SECTIONS });
    await openJob(page, id);
    const card = summaryCard(page);

    // With no lines, no divider or anything else stands over The job.
    await expect(
      card.locator(":scope > :first-child").getByRole("heading"),
    ).toHaveText("The job");
    await expect(card.getByRole("heading", { level: 2 })).toHaveText(HEADINGS);
    for (const heading of REMOVED_HEADINGS) {
      await expect(
        card.getByRole("heading", { name: heading, exact: true }),
      ).toHaveCount(0);
    }
    const boxes = [];
    for (const heading of HEADINGS) {
      boxes.push(await boxOf(sectionOf(card, heading)));
    }
    for (let index = 1; index < boxes.length; index += 1) {
      const above = boxes[index - 1];
      expect(boxes[index].y).toBeGreaterThanOrEqual(above.y + above.height - 1);
    }

    const job = sectionOf(card, "The job");
    await expect(job.getByRole("listitem")).toHaveCount(0);
    await expect(job.locator("p")).toHaveText(SECTIONS.theJob);

    const pay = sectionOf(card, "Pay and benefits");
    await expect(pay.getByRole("list")).toHaveCount(1);
    await expect(pay.getByRole("listitem")).toHaveText(PAY);
    await expect(pay.getByRole("list")).toHaveCSS("list-style-type", "disc");
    await expect(pay.locator("p")).toHaveCount(0);

    const heading = await boxOf(
      card.getByRole("heading", { name: "The job", exact: true }),
    );
    const text = await boxOf(job.locator("p"));
    expect(text.y).toBeGreaterThanOrEqual(heading.y + heading.height - 1);
    await expect(card.getByText(SUMMARY, { exact: true })).toHaveCount(0);
  });

  test("shows The company over The job, with its two lines under it @smoke", async ({
    page,
  }) => {
    const lines = ["Tide tables for small ports", "About 40 people"];
    const { id } = seedFullJob({
      summarySections: { ...SECTIONS, theCompany: lines },
    });
    await openJob(page, id);
    const card = summaryCard(page);

    await expect(card.getByRole("heading", { level: 2 })).toHaveText([
      "The company",
      ...HEADINGS,
    ]);
    const company = sectionOf(card, "The company");
    await expect(company.getByRole("listitem")).toHaveText(lines);
    const companyBox = await boxOf(company);
    const job = await boxOf(
      card.getByRole("heading", { name: "The job", exact: true }),
    );
    expect(job.y).toBeGreaterThanOrEqual(companyBox.y + companyBox.height - 1);
  });

  test("shows a section with no items as Not stated, in the muted color", async ({
    page,
  }) => {
    const { id } = seedFullJob({
      summarySections: { ...SECTIONS, payAndBenefits: [] },
    });
    await openJob(page, id);
    const pay = sectionOf(summaryCard(page), "Pay and benefits");

    await expect(pay.getByRole("list")).toHaveCount(0);
    await expect(pay.locator("p")).toHaveText("Not stated");
    await expect(pay.locator("p")).toHaveCSS("color", GRAY);
  });

  test("shows the one-line summary and none of the section headings for a score with no sections", async ({
    page,
  }) => {
    const { id } = seedFullJob();
    await openJob(page, id);

    await expectOneLineSummary(page);
  });

  test("shows markup and a link in an item as characters, not as elements @smoke", async ({
    page,
  }) => {
    const markup = '<b>Bold</b> and <a href="https://example.com/x">a link</a>';
    const { id } = seedFullJob({
      summarySections: {
        ...SECTIONS,
        theJob: [markup],
        payAndBenefits: [markup, "<script>window.pwned = 1</script>", "Plain"],
      },
    });
    await openJob(page, id);
    const card = summaryCard(page);

    await expect(sectionOf(card, "The job").locator("p")).toHaveText(markup);
    await expect(
      sectionOf(card, "Pay and benefits").getByRole("listitem").first(),
    ).toHaveText(markup);
    await expect(card.locator("b")).toHaveCount(0);
    await expect(card.getByRole("link")).toHaveCount(0);
    await expect(card.locator("script")).toHaveCount(0);
    expect(await page.evaluate(() => "pwned" in window)).toBe(false);
  });
});
