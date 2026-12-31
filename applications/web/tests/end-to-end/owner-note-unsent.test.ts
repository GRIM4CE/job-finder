import { expect, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import { gapsCard, resumeCard } from "./job-page-screen.ts";
import {
  addButton,
  endOf,
  FIRST,
  floatingCard,
  line,
  lineAdd,
  lineBox,
  noteBox,
  notesSection,
  openCardOf,
  openSheetNotes,
  savedNotes,
  SETTLE_MILLISECONDS,
  SUMMARY_TEXT,
  THIRD,
  UNNOTED,
} from "./owner-notes-screen.ts";
import { boxOf, LAPTOP, PHONE } from "./screen-actions.ts";

// Two lines, so that a box that holds it is taller than an empty one.
const UNSENT = "Say for whom the screens were built.\nAnd how many of them.";
const OTHER_UNSENT = "Name the framework.";
const SUMMARY_UNSENT = "Open with the platform work.";

// Leaves the card by Escape, so that nothing is over the lines.
async function closeCard(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(floatingCard(page)).toBeHidden();
}

async function typeAndClose(
  page: Page,
  words: string,
  text: string,
): Promise<void> {
  await openCardOf(page, words);
  await lineBox(page).fill(text);
  await closeCard(page);
}

async function expectKept(
  page: Page,
  words: string,
  text: string,
): Promise<void> {
  await openCardOf(page, words);
  await expect(lineBox(page)).toHaveValue(text);
  await expect(lineAdd(page)).toBeVisible();
}

async function expectEmpty(page: Page, words: string): Promise<void> {
  await openCardOf(page, words);
  await expect(lineBox(page)).toHaveValue("");
  await expect(lineAdd(page)).toBeHidden();
}

// Off the sheet and every card.
async function pointAway(page: Page): Promise<void> {
  await page.mouse.move(2, 2);
}

test.describe(`an unsent note at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is in its box when the bullet is opened again after Escape @smoke", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await openCardOf(page, FIRST);
    const empty = await boxOf(lineBox(page));
    await lineBox(page).fill(UNSENT);
    const typed = await boxOf(lineBox(page));
    expect(typed.height).toBeGreaterThan(empty.height);
    await closeCard(page);

    await expectKept(page, FIRST, UNSENT);

    expect((await boxOf(lineBox(page))).height).toBe(typed.height);
    expect(savedNotes()).toEqual([]);
  });

  test("is kept over a click outside, a second press and another line's card", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const card = floatingCard(page);
    await openCardOf(page, FIRST);
    await lineBox(page).fill(UNSENT);

    await resumeCard(page).getByRole("heading", { name: "Resume" }).click();
    await expect(card).toBeHidden();

    await expectKept(page, FIRST, UNSENT);
    await line(page, FIRST).press("Enter");
    await expect(card).toBeHidden();

    await openCardOf(page, THIRD);
    await closeCard(page);
    await expectKept(page, FIRST, UNSENT);

    // Straight from one line's card to another's.
    const other = line(page, UNNOTED);
    await other.click({ position: await endOf(other) });
    await expect(other).toHaveAttribute("aria-expanded", "true");
    await closeCard(page);
    await expectKept(page, FIRST, UNSENT);
  });

  test("is kept for its own line alone, the summary's included", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await typeAndClose(page, FIRST, UNSENT);

    await expectEmpty(page, UNNOTED);
    await lineBox(page).fill(OTHER_UNSENT);
    await closeCard(page);
    await expectEmpty(page, SUMMARY_TEXT);
    await lineBox(page).fill(SUMMARY_UNSENT);
    await closeCard(page);

    await expectKept(page, UNNOTED, OTHER_UNSENT);
    await closeCard(page);
    await expectKept(page, FIRST, UNSENT);
    await closeCard(page);
    await expectKept(page, SUMMARY_TEXT, SUMMARY_UNSENT);
  });

  test("is gone once it is sent or deleted", async ({ page }) => {
    await openSheetNotes(page);
    const card = floatingCard(page);
    await openCardOf(page, FIRST);
    await lineBox(page).fill(OTHER_UNSENT);
    await lineAdd(page).click();
    await expect(card).toBeHidden();
    await expect(
      resumeCard(page).getByRole("paragraph").filter({ hasText: OTHER_UNSENT }),
    ).toBeVisible();

    await expectEmpty(page, FIRST);
    // Spaces alone are sent too, and save nothing.
    await lineBox(page).fill("   ");
    await lineAdd(page).click();
    await expect(card).toBeHidden();

    await expectEmpty(page, FIRST);
    await lineBox(page).fill(UNSENT);
    await closeCard(page);
    await expectKept(page, FIRST, UNSENT);
    await lineBox(page).fill("");
    await closeCard(page);

    await expectEmpty(page, FIRST);
    expect(savedNotes()).toEqual([OTHER_UNSENT]);
  });

  test("is gone after a reload, and after the notes are hidden", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await typeAndClose(page, FIRST, UNSENT);

    await page.reload();
    await expectEmpty(page, FIRST);
    await lineBox(page).fill(UNSENT);
    await closeCard(page);

    await page.getByRole("link", { name: "Hide notes" }).click();
    await expect(line(page, FIRST)).toHaveCount(0);
    await gapsCard(page).getByRole("link", { name: "Show notes" }).click();

    await expectEmpty(page, FIRST);
  });

  test("stays while a note added from the Review card refreshes the page", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await typeAndClose(page, FIRST, UNSENT);

    await noteBox(page).fill(OTHER_UNSENT);
    await addButton(page).click();
    await expect(notesSection(page).getByRole("listitem")).toHaveCount(1);

    await expectKept(page, FIRST, UNSENT);
  });

  test("does not hold a pointed card until its box is used", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const card = floatingCard(page);
    const first = line(page, FIRST);
    const other = line(page, UNNOTED);
    await typeAndClose(page, FIRST, UNSENT);
    await pointAway(page);

    await first.hover();
    await expect(lineBox(page)).toHaveValue(UNSENT);
    await pointAway(page);
    await expect(card).toBeHidden();

    await first.hover();
    await expect(card).toBeVisible();
    await other.hover({ position: await endOf(other) });
    await expect(other).toHaveAttribute("aria-expanded", "true");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await pointAway(page);
    await expect(card).toBeHidden();

    await first.hover();
    await lineBox(page).click();
    await pointAway(page);
    await page.waitForTimeout(SETTLE_MILLISECONDS);
    await expect(card).toBeVisible();
    // Once used, the text holds the card without the focus too.
    await lineBox(page).blur();
    await lineBox(page).hover();
    await pointAway(page);
    await page.waitForTimeout(SETTLE_MILLISECONDS);
    await expect(card).toBeVisible();
    await expect(lineBox(page)).toHaveValue(UNSENT);
  });
});

test.describe(`an unsent note at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("is in its box when the bullet is tapped again after a tap outside", async ({
    page,
  }) => {
    await openSheetNotes(page, "&open=resume");
    const card = floatingCard(page);
    await line(page, FIRST).tap();
    await lineBox(page).fill(UNSENT);

    await resumeCard(page).getByRole("heading", { name: "Resume" }).tap();
    await expect(card).toBeHidden();
    await line(page, FIRST).tap();

    await expect(lineBox(page)).toHaveValue(UNSENT);
    await expect(lineAdd(page)).toBeVisible();
  });
});
