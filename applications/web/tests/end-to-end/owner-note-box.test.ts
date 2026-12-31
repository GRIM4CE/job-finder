import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  addButton,
  FIRST,
  floatingCard,
  line,
  lineAdd,
  lineBox,
  noteBox,
  notesSection,
  ONE_LINERS,
  oneLiner,
  openCardOf,
  openResumeTab,
  openSheetNotes,
} from "./owner-notes-screen.ts";
import { scrollTopTo } from "./job-page-screen.ts";
import {
  boxOf,
  field,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

// The room between a line and its card.
const CARD_GAP = 8;
// More lines than a card has room for.
const TOO_MANY_LINES = Array.from({ length: 40 }, () => "More.").join("\n");

// How many lines of its text a box is tall.
async function linesTallOf(box: Locator): Promise<number> {
  return box.evaluate((element: HTMLElement) => {
    const style = getComputedStyle(element);
    const around = [
      style.paddingTop,
      style.paddingBottom,
      style.borderTopWidth,
      style.borderBottomWidth,
    ].reduce((sum, width) => sum + Number.parseFloat(width), 0);
    return (
      (element.offsetHeight - around) / Number.parseFloat(style.lineHeight)
    );
  });
}

// Enter sends at a laptop's width, so Shift+Enter is what breaks the line there.
async function typeTwoLines(
  page: Page,
  box: Locator,
  lineBreak = "Shift+Enter",
): Promise<void> {
  await box.click();
  await page.keyboard.type("Lead with the platform work.");
  await page.keyboard.press(lineBreak);
  await page.keyboard.type("Cut the video feed.");
}

test.describe(`the note box at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is one line tall until its text needs more, in the Review card", async ({
    page,
  }) => {
    await openResumeTab(page);
    const box = noteBox(page);
    await expect(box).toBeVisible();
    await expect(box).toHaveCSS("resize", "none");
    expect(await linesTallOf(box)).toBeLessThan(2);
    await box.click();
    await expect(box).toBeFocused();
    expect(await linesTallOf(box)).toBeLessThan(2);

    await typeTwoLines(page, box);
    expect(await linesTallOf(box)).toBeGreaterThanOrEqual(2);

    // A wrap makes a line as a line break does, and text taken out takes it.
    await box.fill("A long note with no break. ".repeat(6));
    expect(await linesTallOf(box)).toBeGreaterThanOrEqual(2);
    await box.fill("Short.");
    expect(await linesTallOf(box)).toBeLessThan(2);

    await typeTwoLines(page, box);
    await addButton(page).click();

    await expect(notesSection(page).getByRole("listitem")).toHaveCount(1);
    await expect(box).toHaveValue("");
    expect(await linesTallOf(box)).toBeLessThan(2);
  });

  test("is one line tall when its card opens, and the card stays the bullet's", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await openCardOf(page, FIRST);
    expect(await linesTallOf(lineBox(page))).toBeLessThan(2);

    await typeTwoLines(page, lineBox(page));

    expect(await linesTallOf(lineBox(page))).toBeGreaterThanOrEqual(2);
    await expect(floatingCard(page)).toBeVisible();
    await expect(line(page, FIRST)).toHaveAttribute("aria-expanded", "true");

    // A word with no break wraps, and does not widen the card.
    await lineBox(page).fill("x".repeat(200));
    expect(
      await floatingCard(page)
        .locator("> *")
        .evaluate((content) => content.scrollWidth - content.clientWidth),
    ).toBe(0);
  });

  // A line near the top of the window has its card under it, and one near the
  // foot above it.
  for (const { side, place, block } of [
    { side: "under", place: 2, block: "center" },
    { side: "above", place: 12, block: "end" },
  ] as const) {
    test(`grows with its box in a card ${side} its line, which it does not cover`, async ({
      page,
    }) => {
      await openSheetNotes(page, "", ONE_LINERS);
      const bullet = line(page, oneLiner(place));
      await bullet.evaluate((element, at) => {
        element.scrollIntoView({ block: at });
      }, block);
      const card = floatingCard(page);
      const opened = await openCardOf(page, oneLiner(place));
      await expect(card).toHaveAttribute("data-side", side);
      expect(await linesTallOf(lineBox(page))).toBeLessThan(2);
      const heightOfCard = async () => (await boxOf(card)).height;
      const gapToLine = async () => {
        const [lineAt, cardAt] = [await boxOf(bullet), await boxOf(card)];
        return side === "under"
          ? cardAt.y - (lineAt.y + lineAt.height)
          : lineAt.y - (cardAt.y + cardAt.height);
      };

      await typeTwoLines(page, lineBox(page));

      expect(await linesTallOf(lineBox(page))).toBeGreaterThanOrEqual(2);
      await expect.poll(heightOfCard).toBeGreaterThan(opened.height);
      expect(await gapToLine()).toBeCloseTo(CARD_GAP, 0);
      await expect(card).toBeVisible();
      await expect(bullet).toHaveAttribute("aria-expanded", "true");

      await lineBox(page).fill("");
      await expect.poll(heightOfCard).toBeCloseTo(opened.height, 0);
      expect(await gapToLine()).toBeCloseTo(CARD_GAP, 0);

      // Past the room it has, the card scrolls inside itself.
      await lineBox(page).fill(TOO_MANY_LINES);
      await expect
        .poll(() =>
          card
            .locator("> *")
            .evaluate((content) => content.scrollHeight - content.clientHeight),
        )
        .toBeGreaterThan(0);
      expect(await gapToLine()).toBeCloseTo(CARD_GAP, 0);
      const tall = await boxOf(card);
      expect(tall.y).toBeGreaterThanOrEqual(0);
      expect(tall.y + tall.height).toBeLessThanOrEqual(LAPTOP.height);
      await expect(lineAdd(page)).toBeAttached();
    });
  }

  // Less room than a card can grow into, under a line or over it. Each case
  // works the window's height out from where the line stands and how tall it is.
  for (const { side, room } of [
    { side: "under", room: 126 },
    { side: "above", room: 134 },
  ] as const) {
    test(`stays inside the window in a card ${side} a line with little room`, async ({
      page,
    }) => {
      await openSheetNotes(page, "", ONE_LINERS);
      const bullet = line(page, oneLiner(6));
      const unscrolled = await boxOf(bullet);
      // The card keeps its gap from the line and from the window's edge.
      const spare = room + 2 * CARD_GAP;
      const height = Math.round(
        side === "under"
          ? Math.min(LAPTOP.height, unscrolled.y + unscrolled.height + spare)
          : spare + unscrolled.height + spare / 2,
      );
      await page.setViewportSize({ width: LAPTOP.width, height });
      await scrollTopTo(
        bullet,
        side === "under" ? height - spare - unscrolled.height : spare,
      );
      const card = floatingCard(page);
      await openCardOf(page, oneLiner(6));
      await expect(card).toHaveAttribute("data-side", side);

      await lineBox(page).fill("One\nTwo\nThree\nFour\nFive");

      const grown = await boxOf(card);
      expect(grown.y).toBeGreaterThanOrEqual(0);
      expect(grown.y + grown.height).toBeLessThanOrEqual(height);
      // The button is at the foot of the box, in the card's own scroll.
      await lineAdd(page).evaluate((button) => {
        button.scrollIntoView({ block: "nearest" });
      });
      const add = await boxOf(lineAdd(page));
      expect(add.y).toBeGreaterThanOrEqual(grown.y);
      expect(add.y + add.height).toBeLessThanOrEqual(grown.y + grown.height);
    });
  }

  test("leaves the profile form's box at its height", async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/profile");
    const box = field(page, "About you and what you want");
    const before = await boxOf(box);

    await box.fill(TOO_MANY_LINES);

    expect((await boxOf(box)).height).toBe(before.height);
    await expect(box).toHaveCSS("resize", "vertical");
  });
});

test.describe(`the note box at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("is one line tall until a second is typed, in the Review card", async ({
    page,
  }) => {
    await openResumeTab(page);
    const box = noteBox(page);
    await expect(box).toBeVisible();
    expect(await linesTallOf(box)).toBeLessThan(2);

    await typeTwoLines(page, box, "Enter");

    expect(await linesTallOf(box)).toBeGreaterThanOrEqual(2);
  });
});
