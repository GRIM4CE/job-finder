// The resume alone at the size it prints (record 0163).
import { expect, type Locator, type Page } from "@playwright/test";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import { test, withDatabaseWhile } from "./database-state.ts";
import {
  addressOf,
  cardNamed,
  gapsCard,
  openJob,
  resumeCard,
  sheetContentOf,
} from "./job-page-screen.ts";
import { openSheetNotes, reviewCard } from "./owner-notes-screen.ts";
import { addResume, savedJobIdOf, seedBuiltJob } from "./resumes.ts";
import { boxOf, LAPTOP, PHONE } from "./screen-actions.ts";

// The sheet with its border: 612 points at 96 to the inch.
const PRINT_WIDTH = 816;
// In the PDF's points.
const TEXT_WIDTH = 468;
const MARGIN = 72;
const BODY_SIZE = 9.5;
const SIZE_TOLERANCE = 0.05;
const SMALLEST_PRINT_BODY = 12.5;
const BUTTON_GAP = 8;
const NARROW_LAPTOP = { width: 1000, height: LAPTOP.height };

const NAME = "Sample Person";
const SUMMARY =
  "UI engineer who builds screens that people read without help, from the first rough sketch to the release. Keeps each page quick on a slow phone, and teaches the team beside them to test what it ships.";
const BULLET =
  "Created the design system four product teams build on, with React components, tokens for color and type and a review step that caught accessibility faults before release.";
const CONTENT: ResumeContent = {
  header: { name: NAME, links: ["sample.person@example.com"] },
  summary: { text: SUMMARY },
  jobs: [
    {
      heading: "Senior UI Engineer",
      dates: "March 2022 – Present",
      lines: [{ bankBulletId: 1, text: BULLET }],
    },
  ],
  projects: [],
};

function sizeLink(page: Page, name: "Full size" | "Fit"): Locator {
  return resumeCard(page).getByRole("link", { name, exact: true });
}

function bodyText(page: Page): Locator {
  return resumeCard(page).locator("p", { hasText: SUMMARY.slice(0, 30) });
}

const keptLines = (page: Page) =>
  resumeCard(page).locator("[data-resume-line]");

function fontSizeOf(text: Locator): Promise<number> {
  return text.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  );
}

// The width inside the card's padding.
function cardRoomOf(page: Page): Promise<number> {
  return resumeCard(page).evaluate((card) => {
    const style = getComputedStyle(card);
    const padding =
      parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    return card.getBoundingClientRect().width - padding;
  });
}

// The sheet, with the body text at its size for the width inside the padding.
async function pageSheetOf(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const sheet = await sheetContentOf(page, NAME);
  const point = sheet.width / TEXT_WIDTH;
  const size = await fontSizeOf(bodyText(page));
  expect(Math.abs(size - BODY_SIZE * point)).toBeLessThanOrEqual(
    SIZE_TOLERANCE,
  );
  return { ...sheet, point, size };
}

test.describe(`full size at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("shows the resume alone at the size it prints, and Fit brings the cards back @smoke", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume");
    const full = await boxOf(sizeLink(page, "Full size"));
    const download = await boxOf(
      resumeCard(page).getByRole("link", { name: "Download PDF" }),
    );
    expect(download.x - (full.x + full.width)).toBeCloseTo(BUTTON_GAP, 0);
    const fitted = await sheetContentOf(page, NAME);
    const lines = await keptLines(page).allTextContents();
    expect(lines.length).toBeGreaterThan(2);

    await sizeLink(page, "Full size").click();

    await expect(sizeLink(page, "Fit")).toBeVisible();
    expect(addressOf(page)).toBe(`/jobs/${String(id)}?tab=resume&size=full`);
    await expect(gapsCard(page)).toBeHidden();
    await expect(reviewCard(page)).toBeHidden();
    await expect(keptLines(page)).toHaveText(lines);
    const sheet = await pageSheetOf(page);
    expect(sheet.outer.width).toBe(PRINT_WIDTH);
    expect(sheet.size).toBeGreaterThan(SMALLEST_PRINT_BODY);
    for (const padding of sheet.padding) {
      const off = Math.abs(padding - MARGIN * sheet.point);
      expect(off).toBeLessThanOrEqual(SIZE_TOLERANCE);
    }
    const card = await boxOf(cardNamed(page, "Resume"));
    const roomLeft = sheet.outer.left - card.x;
    const roomRight = card.x + card.width - sheet.outer.right;
    expect(Math.abs(roomLeft - roomRight)).toBeLessThanOrEqual(1);

    await sizeLink(page, "Fit").click();

    await expect(sizeLink(page, "Full size")).toBeVisible();
    expect(addressOf(page)).toBe(`/jobs/${String(id)}?tab=resume`);
    await expect(gapsCard(page)).toBeVisible();
    const again = await sheetContentOf(page, NAME);
    expect(again.outer.width).toBe(fitted.outer.width);
  });

  test("keeps the notes on through Full size and Fit", async ({ page }) => {
    await openSheetNotes(page);
    const highlight = resumeCard(page).locator("mark").first();
    await expect(highlight).toBeVisible();

    await sizeLink(page, "Full size").click();

    await expect(sizeLink(page, "Fit")).toBeVisible();
    expect(addressOf(page)).toContain("notes=on&size=full");
    await expect(highlight).toBeVisible();

    await sizeLink(page, "Fit").click();

    await expect(sizeLink(page, "Full size")).toBeVisible();
    expect(addressOf(page)).toContain("notes=on");
    expect(addressOf(page)).not.toContain("size=");
  });

  test("keeps notes=on from the address where the resume has no notes", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume&notes=on");

    await sizeLink(page, "Full size").click();

    await expect(sizeLink(page, "Fit")).toBeVisible();
    const address = `/jobs/${String(id)}?tab=resume&notes=on`;
    expect(addressOf(page)).toBe(`${address}&size=full`);

    await sizeLink(page, "Fit").click();

    await expect(sizeLink(page, "Full size")).toBeVisible();
    expect(addressOf(page)).toBe(address);
  });

  test("keeps notes=on while a rebuild hides the notes", async ({ page }) => {
    await openSheetNotes(page);
    const id = Number(new URL(page.url()).pathname.split("/").at(-1));
    await withDatabaseWhile(async (database) => {
      const savedJobId = savedJobIdOf(database, id);
      await addResume(database, { savedJobId, state: "building" });
    });
    await page.reload();
    await expect(resumeCard(page).locator("mark")).toHaveCount(0);

    await sizeLink(page, "Full size").click();

    await expect(sizeLink(page, "Fit")).toBeVisible();
    expect(addressOf(page)).toContain("notes=on&size=full");

    await sizeLink(page, "Fit").click();

    await expect(sizeLink(page, "Full size")).toBeVisible();
    expect(addressOf(page)).toContain("notes=on");
    expect(addressOf(page)).not.toContain("size=");
  });

  test("is not there for a resume with no kept lines", async ({ page }) => {
    const id = await seedBuiltJob(CONTENT, { isBuiltBeforeLines: true });
    await openJob(page, id, "?tab=resume");

    await expect(
      resumeCard(page).getByRole("link", { name: "Download PDF" }),
    ).toBeVisible();
    await expect(sizeLink(page, "Full size")).toHaveCount(0);

    await page.goto(`/jobs/${String(id)}?tab=resume&size=full`);

    await expect(gapsCard(page)).toBeVisible();
    await expect(sizeLink(page, "Fit")).toHaveCount(0);
  });

  test("is as wide as its card in a narrower window", async ({ page }) => {
    await page.setViewportSize(NARROW_LAPTOP);
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume&size=full");
    await expect(sizeLink(page, "Fit")).toBeVisible();

    const sheet = await pageSheetOf(page);

    expect(sheet.outer.width).toBeLessThan(PRINT_WIDTH);
    const room = await cardRoomOf(page);
    expect(sheet.outer.width).toBeLessThanOrEqual(room);
    expect(sheet.outer.width).toBeCloseTo(room, 0);
  });
});

test.describe(`full size at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("shows the tab as without it", async ({ page }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume&size=full");

    await expect(gapsCard(page)).toBeVisible();
    await expect(sizeLink(page, "Full size")).toBeHidden();
    await expect(sizeLink(page, "Fit")).toBeHidden();

    await page.goto(`/jobs/${String(id)}?tab=resume&open=resume&size=full`);

    await expect(bodyText(page)).toBeVisible();
    await expect(bodyText(page)).toHaveCSS("font-size", "14px");
    await expect(sizeLink(page, "Fit")).toBeHidden();
  });
});
