import { expect } from "@playwright/test";
import {
  columnOf,
  footerLine,
  weekStartText,
  openRange,
  rangeLink,
  seedApplications,
  weekButtons,
} from "./analytics-graph-screen.ts";
import { test } from "./database-state.ts";
import { boxOf, LAPTOP, PHONE, startSignedIn } from "./screen-actions.ts";
import { expectWholeInRow } from "./scrolling-row-screen.ts";

const PACIFIC_BLUE = "rgb(70, 177, 201)";
const JET_BLACK = "rgb(32, 38, 43)";
const WHITE = "rgb(255, 255, 255)";
// How far a link's ring reaches past the link.
const RING_REACH = 2;
const RANGE_NAMES = ["2 weeks", "Month", "3 months", "6 months", "Year"];

// Applications this week are dated now, which is in this week whenever the
// test runs; earlier ones are whole weeks before it.
test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the five range links mark the chosen one, and 2 weeks is the default", async ({
    page,
  }) => {
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "");

    await expect(
      page.getByRole("navigation", { name: "Range" }).getByRole("link"),
    ).toHaveText(RANGE_NAMES);
    await expect(rangeLink(page, "2 weeks")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(rangeLink(page, "2 weeks")).toHaveCSS(
      "background-color",
      JET_BLACK,
    );
    await expect(rangeLink(page, "Month")).toHaveCSS("background-color", WHITE);
    await openRange(page, "?range=six-months");
    await expect(rangeLink(page, "6 months")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByRole("navigation", { name: "Range" }).locator("[aria-current]"),
    ).toHaveCount(1);
  });

  test("a week at the goal is Pacific Blue, one under it is not, and this week is lighter", async ({
    page,
  }) => {
    seedApplications(3, 2);
    seedApplications(10, 1);
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const buttons = weekButtons(page);
    await expect(columnOf(buttons.nth(24))).toHaveCSS(
      "background-color",
      PACIFIC_BLUE,
    );
    await expect(columnOf(buttons.nth(23))).not.toHaveCSS(
      "background-color",
      PACIFIC_BLUE,
    );
    await expect(columnOf(buttons.nth(25))).toHaveCSS("opacity", "0.5");
    await expect(columnOf(buttons.nth(24))).toHaveCSS("opacity", "1");
  });

  test("this week at the goal is Pacific Blue at 55 percent", async ({
    page,
  }) => {
    seedApplications(10, 0);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const current = columnOf(weekButtons(page).nth(25));
    await expect(current).toHaveCSS("background-color", PACIFIC_BLUE);
    await expect(current).toHaveCSS("opacity", "0.55");
  });

  test("tapping a week turns it black and shows its numbers, and tapping again undoes it @smoke", async ({
    page,
  }) => {
    seedApplications(10, 1);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const line = `Week of ${weekStartText(1)}: 10 sent, 0 interviews live, 0 rejections.`;
    const button = weekButtons(page).nth(24);
    await expect(button).toHaveAccessibleName(line);
    await expect(footerLine(page, "Tap a week for its numbers.")).toBeVisible();

    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(columnOf(button)).toHaveCSS("background-color", JET_BLACK);
    await expect(columnOf(button)).toHaveCSS("opacity", "1");
    await expect(footerLine(page, line)).toBeVisible();
    await expect(footerLine(page, "Tap a week for its numbers.")).toHaveCount(
      0,
    );

    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(columnOf(button)).toHaveCSS("background-color", PACIFIC_BLUE);
    await expect(footerLine(page, "Tap a week for its numbers.")).toBeVisible();

    await button.focus();
    await page.keyboard.press("Enter");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(footerLine(page, line)).toBeVisible();

    const emptyButton = weekButtons(page).nth(21);
    await emptyButton.click();
    await expect(emptyButton).toHaveAttribute("aria-pressed", "true");
    await expect(
      footerLine(
        page,
        `Week of ${weekStartText(4)}: 0 sent, 0 interviews live, 0 rejections.`,
      ),
    ).toBeVisible();
  });
});

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the five range links stay on one row that scrolls on its own, and the page does not", async ({
    page,
  }) => {
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "");

    const links = page
      .getByRole("navigation", { name: "Range" })
      .getByRole("link");
    await expect(links).toHaveCount(5);
    const tops: number[] = [];
    for (let index = 0; index < 5; index += 1) {
      tops.push((await boxOf(links.nth(index))).y);
    }
    expect(new Set(tops).size).toBe(1);
    const row = page.getByRole("navigation", { name: "Range" });
    const sizes = await row.evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }));
    expect(sizes.scroll).toBeGreaterThan(sizes.client);
    const pageSizes = await page.evaluate(() => ({
      client: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(pageSizes.scroll).toBe(pageSizes.client);

    await links.last().focus();
    await expect(links.last()).toBeInViewport();
  });

  test("a range link reached with the Tab key is whole in the row, with room for its ring", async ({
    page,
  }) => {
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "");

    await rangeLink(page, "2 weeks").focus();
    for (const name of RANGE_NAMES.slice(1)) {
      await page.keyboard.press("Tab");
      await expect(rangeLink(page, name)).toBeFocused();
    }
    const row = await boxOf(page.getByRole("navigation", { name: "Range" }));
    const year = await boxOf(rangeLink(page, "Year"));
    expect(year.x - RING_REACH).toBeGreaterThanOrEqual(row.x);
    expect(year.x + year.width + RING_REACH).toBeLessThanOrEqual(
      row.x + row.width,
    );
  });

  test("the Tab key onto a range link that is already whole leaves the row still", async ({
    page,
  }) => {
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "");
    const row = page.getByRole("navigation", { name: "Range" });
    const rowPlace = () => row.evaluate((element) => element.scrollLeft);
    const press = async (key: string, name: string) => {
      await page.keyboard.press(key);
      await expect(rangeLink(page, name)).toBeFocused();
    };

    await rangeLink(page, "2 weeks").focus();
    for (const name of RANGE_NAMES.slice(1, -1)) {
      await press("Tab", name);
      expect(await rowPlace()).toBe(0);
    }

    await press("Tab", "Year");
    const atEnd = await rowPlace();
    for (const name of RANGE_NAMES.slice(1, -1).reverse()) {
      await press("Shift+Tab", name);
      expect(await rowPlace()).toBe(atEnd);
    }
  });

  test("a page opened on Year shows its link in the row", async ({ page }) => {
    seedApplications(1, 0);
    await startSignedIn(page);

    await openRange(page, "?range=year");

    await expectWholeInRow(
      rangeLink(page, "Year"),
      page.getByRole("navigation", { name: "Range" }),
    );
  });
});
