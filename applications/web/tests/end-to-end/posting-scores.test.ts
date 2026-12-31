import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  badgeOf,
  BADGE_RIGHT_TOLERANCE,
  cardOf,
  expectPopoverShown,
  GRAY,
  GREEN,
  RED,
  SCORED_SUMMARY,
  SCORED_TAGS,
  startWithThreeScores,
  tagsOf,
} from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";

for (const [name, viewport] of [
  ["phone", PHONE],
  ["laptop", LAPTOP],
] as const) {
  test.describe(`the badges, at the ${name} width`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test("show green, gray and red with their numbers, and place the link, time, industry, summary, tags and Save as the width asks", async ({
      page,
    }) => {
      await startWithThreeScores(page);

      const high = cardOf(page, "High Score");
      const middle = cardOf(page, "Middle Score");
      await expect(badgeOf(high)).toHaveText("88");
      await expect(badgeOf(high)).toHaveCSS("background-color", GREEN);
      await expect(badgeOf(middle)).toHaveText("70");
      await expect(badgeOf(middle)).toHaveCSS("background-color", GRAY);
      await expect(badgeOf(high)).toHaveAccessibleName(
        "Worth applying 88. Show the three scores.",
      );
      await expect(
        high.getByText("Northwind Labs, Software, Remote", { exact: true }),
      ).toBeVisible();
      await expect(
        high.getByText(SCORED_SUMMARY, { exact: true }),
      ).toBeVisible();
      await expect(tagsOf(high)).toHaveText(SCORED_TAGS);
      await expectNoSidewaysScroll(page, viewport.width);

      const card = await boxOf(high);
      const badge = await boxOf(badgeOf(high));
      const company = await boxOf(high.getByText("Northwind Labs, Software"));
      const summary = await boxOf(
        high.getByText(SCORED_SUMMARY, { exact: true }),
      );
      const tags = await boxOf(
        high.getByRole("list", { name: "Technologies" }),
      );
      const save = await boxOf(high.getByRole("button", { name: "Save" }));
      const title = await boxOf(
        high.getByRole("heading", { name: "High Score" }),
      );
      const link = await boxOf(
        high.getByRole("link", { name: "Posting link" }),
      );
      const time = await boxOf(high.getByText(/ ago$/));
      expect(badge.x + badge.width).toBeGreaterThan(card.x + card.width - 20);
      expect(badge.y).toBeLessThan(title.y + title.height);
      expect(summary.y).toBeGreaterThanOrEqual(company.y + company.height);
      expect(tags.y).toBeGreaterThanOrEqual(summary.y + summary.height);
      expect(save.x + save.width).toBeGreaterThan(card.x + card.width - 20);
      if (viewport === LAPTOP) {
        expect(link.y).toBeGreaterThanOrEqual(badge.y + badge.height);
        expect(time.y).toBeGreaterThanOrEqual(badge.y + badge.height);
        expect(
          Math.abs(link.x + link.width - (badge.x + badge.width)),
        ).toBeLessThanOrEqual(BADGE_RIGHT_TOLERANCE);
        expect(link.y).toBeLessThan(summary.y);
        expect(link.x).toBeGreaterThan(summary.x + 400);
        expect(save.y + save.height).toBeGreaterThan(tags.y);
        expect(card.y + card.height - (save.y + save.height)).toBeLessThan(24);
      } else {
        expect(link.x).toBeLessThan(card.x + card.width / 2);
        expect(link.y).toBeGreaterThan(badge.y + badge.height);
        expect(link.y).toBeGreaterThanOrEqual(tags.y + tags.height);
        expect(save.y).toBeGreaterThanOrEqual(tags.y + tags.height);
      }

      await page.goto("/?view=low");
      const low = cardOf(page, "Low Score");
      await expect(badgeOf(low)).toHaveText("54");
      await expect(badgeOf(low)).toHaveCSS("background-color", RED);
    });
  });
}

test.describe("the popover on a phone", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("opens on a tap, closes on a second tap, and closes on Escape after a tap", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");
    await expectPopoverShown(card, false);

    await badgeOf(card).tap();
    await expectPopoverShown(card, true);
    await badgeOf(card).tap();
    await expectPopoverShown(card, false);

    await badgeOf(card).tap();
    await expectPopoverShown(card, true);
    await page.keyboard.press("Escape");
    await expectPopoverShown(card, false);
  });

  test("closes on a tap outside, covers the card's text without moving it, is right-aligned under the badge, and closes when another card's badge is tapped", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");
    const before = await boxOf(card);
    const nextBefore = await boxOf(cardOf(page, "Middle Score"));

    await badgeOf(card).tap();

    await expectPopoverShown(card, true);
    expect(await boxOf(card)).toEqual(before);
    expect(await boxOf(cardOf(page, "Middle Score"))).toEqual(nextBefore);
    const badge = await boxOf(badgeOf(card));
    const popover = await boxOf(
      card.getByText("Can do", { exact: true }).locator("xpath=ancestor::dl"),
    );
    expect(popover.y).toBeGreaterThan(badge.y + badge.height);
    expect(badge.x + badge.width).toBeGreaterThanOrEqual(
      popover.x + popover.width - BADGE_RIGHT_TOLERANCE,
    );
    await expectNoSidewaysScroll(page, PHONE.width);

    await page.getByRole("main").tap({ position: { x: 2, y: 2 } });
    await expectPopoverShown(card, false);

    await badgeOf(card).tap();
    await badgeOf(cardOf(page, "Middle Score")).tap();

    await expect(badgeOf(card)).toHaveAttribute("aria-expanded", "false");
    await expect(badgeOf(cardOf(page, "Middle Score"))).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});

test.describe("the popover on a laptop", () => {
  test.use({ viewport: LAPTOP });

  test("opens while the pointer is over the badge, stays open while it moves onto the popover, and closes when it leaves both", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");
    await badgeOf(card).hover();
    await expectPopoverShown(card, true);

    await card.getByText("Want it", { exact: true }).hover();

    await expectPopoverShown(card, true);
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, false);
  });

  test("hovering and then clicking pins it open after the pointer leaves, and a click outside closes it", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");

    await badgeOf(card).hover();
    await badgeOf(card).click();
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, true);

    await page.getByRole("main").click({ position: { x: 2, y: 2 } });
    await expectPopoverShown(card, false);
  });

  test("a second click unpins it once the pointer has left, and Escape closes a pinned one", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");

    await badgeOf(card).click();
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, true);
    await badgeOf(card).click();
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, false);

    await badgeOf(card).click();
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, true);
    await page.keyboard.press("Escape");
    await expectPopoverShown(card, false);
  });

  test("Escape does not end a hover, and unpins a pinned popover but it stays open while the pointer is over it, and closes when the pointer leaves", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");

    await badgeOf(card).hover();
    await expectPopoverShown(card, true);
    await page.keyboard.press("Escape");
    await expectPopoverShown(card, true);
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, false);

    await badgeOf(card).hover();
    await badgeOf(card).click();
    await page.keyboard.press("Escape");
    await expectPopoverShown(card, true);
    await page.mouse.move(5, 5);
    await expectPopoverShown(card, false);
  });

  test("opens from the keyboard with Enter or Space and closes with Escape", async ({
    page,
  }) => {
    await startWithThreeScores(page);
    const card = cardOf(page, "High Score");

    await badgeOf(card).focus();
    await page.keyboard.press("Enter");
    await expectPopoverShown(card, true);
    await page.keyboard.press("Escape");
    await expectPopoverShown(card, false);
    await page.keyboard.press("Space");
    await expectPopoverShown(card, true);
  });
});
