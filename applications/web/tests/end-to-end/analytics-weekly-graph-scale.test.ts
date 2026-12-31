import { daysIntoWeek } from "@job-finder/database/application-counts";
import { saveWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { expect, type Page } from "@playwright/test";
import {
  columnOf,
  DAY_LABELS,
  footerLine,
  openRange,
  pairsOf,
  scale,
  seedApplications,
  seedLiveInterviews,
  seedRejections,
  seedTwelveApplicationsThisWeek,
  weekButtons,
  twoWeeksRangeText,
} from "./analytics-graph-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

const RANGES = [
  "",
  "?range=six-months",
  "?range=month",
  "?range=three-months",
  "?range=year",
];

async function visitEveryRange(
  page: Page,
  width: number,
  onEachRange?: () => Promise<void>,
): Promise<void> {
  seedTwelveApplicationsThisWeek();
  seedLiveInterviews();
  seedRejections();
  await startSignedIn(page);
  for (const query of RANGES) {
    await openRange(page, query);
    await expect(
      page.getByRole("heading", { level: 1, name: "Analytics" }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "This week",
      "Is applying turning into interviews?",
      "What came of what I sent?",
    ]);
    await expect(
      page.getByRole("meter", { name: "Applications this week" }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page, width);
    await onEachRange?.();
  }
}

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the scale, goal line and legend of 6 months", async ({ page }) => {
    seedApplications(12, 1);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    await expect(scale(page)).toHaveText(["0", "5", "10", "15"]);
    await expect(page.getByText("Goal 10", { exact: true })).toBeVisible();
    await expect(page.getByText("Week at your goal")).toBeVisible();
    await expect(page.getByText("Week under it")).toBeVisible();
    await expect(page.getByText("Tap a week for its numbers.")).toBeVisible();

    await openRange(page, "?range=year");
    await expect(
      page.getByText(
        "Tap a week for its numbers. Swipe back for earlier weeks.",
      ),
    ).toBeVisible();
  });

  test("the 2 weeks range has days, a scale of 2, no goal line and its own words", async ({
    page,
  }) => {
    seedApplications(1, 0);
    seedApplications(1, 1);
    await startSignedIn(page);
    await openRange(page, "");

    await expect(scale(page)).toHaveText(["0", "2"]);
    await expect(page.getByTestId("weekly-columns-goal-line")).toHaveCount(0);
    await expect(page.getByText("Goal 10", { exact: true })).toHaveCount(0);
    await expect(
      page.getByText(
        "2 applications in the last 2 weeks, with none live now.",
        {
          exact: true,
        },
      ),
    ).toBeVisible();
    await expect(page.getByText("Sent that day")).toBeVisible();
    await expect(page.getByText("Week at your goal")).toHaveCount(0);
    await expect(page.getByText("Week under it")).toHaveCount(0);
    await expect(footerLine(page, "Tap a day for its numbers.")).toBeVisible();
    const todayIndex =
      DAY_LABELS.length + daysIntoWeek(new Date(), serverTimeZone());
    const buttons = weekButtons(page);
    await expect(columnOf(buttons.nth(todayIndex))).toHaveCSS("opacity", "0.5");
    await expect(
      columnOf(buttons.nth(todayIndex - DAY_LABELS.length)),
    ).toHaveCSS("opacity", "1");
    await expect(buttons).toHaveCount(todayIndex + 1);
    await expect(page.getByTestId("weekly-column")).toHaveCount(todayIndex + 1);
    for (const label of DAY_LABELS) {
      await expect(page.getByText(label, { exact: true })).toHaveCount(2);
    }
    await expect(page.getByText(twoWeeksRangeText())).toBeVisible();
  });

  test("the 2 weeks range with nothing sent in it still has a scale of 0 and 2", async ({
    page,
  }) => {
    seedApplications(1, 3);
    await startSignedIn(page);
    await openRange(page, "");

    await expect(scale(page)).toHaveText(["0", "2"]);
    await expect(
      page.getByText(
        "0 applications in the last 2 weeks, with none live now.",
        {
          exact: true,
        },
      ),
    ).toBeVisible();
  });

  test("every range shows every card, with Analytics open under the divider and its Overview current, and no sideways scroll", async ({
    page,
  }) => {
    await visitEveryRange(page, LAPTOP.width, async () => {
      const link = sidebar(page).getByRole("link", { name: "Analytics" });
      const divider = await boxOf(sidebar(page).getByRole("separator").last());
      expect((await boxOf(link)).y).toBeGreaterThan(divider.y + divider.height);
      await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText(
        "Overview",
      );
    });
  });
});

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("Year scrolls sideways and opens on the newest weeks, and 6 months does not", async ({
    page,
  }) => {
    seedApplications(2, 1);
    await startSignedIn(page);

    await openRange(page, "?range=year");
    const scroll = page.getByTestId("weekly-columns-scroll");
    const year = await scroll.evaluate((element) => ({
      left: element.scrollLeft,
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(year.scrollWidth).toBeGreaterThan(year.width);
    expect(year.left + year.width).toBeGreaterThanOrEqual(year.scrollWidth - 1);

    await openRange(page, "?range=six-months");
    const sixMonths = await scroll.evaluate((element) => ({
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(sixMonths.scrollWidth).toBeLessThanOrEqual(sixMonths.width);
  });

  test("the 2 weeks range shows every other day name on a phone, none touching", async ({
    page,
  }) => {
    seedApplications(1, 0);
    await startSignedIn(page);
    await openRange(page, "");

    const names = page
      .getByTestId("weekly-columns-scroll")
      .locator("span")
      .filter({ hasText: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/ });
    await expect(names).toHaveCount(14);
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    for (let index = 0; index < 14; index += 1) {
      if (await names.nth(index).isVisible()) {
        boxes.push(await boxOf(names.nth(index)));
      }
    }
    expect(boxes).toHaveLength(7);
    for (const [first, second] of pairsOf(boxes)) {
      const isApart =
        first.x + first.width <= second.x || second.x + second.width <= first.x;
      expect(isApart).toBe(true);
    }
    await expect(names.last()).toBeVisible();
  });

  test("the goal is written on the scale and not at the line's end", async ({
    page,
  }) => {
    seedApplications(12, 1);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    await expect(scale(page)).toHaveText(["0", "5", "10", "15"]);
    await expect(page.getByText("Goal 10", { exact: true })).toBeHidden();
  });

  test("a goal of 9 is on the scale beside 10 without covering it", async ({
    page,
  }) => {
    withDatabase((database) => {
      saveWeeklyGoal(database, 9);
    });
    seedApplications(12, 1);
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    await expect(scale(page)).toHaveText(["0", "5", "9", "10", "15"]);
    const boxes: { x: number; y: number; width: number; height: number }[] = [];
    for (let index = 0; index < 5; index += 1) {
      const label = scale(page).nth(index);
      await expect(label).toBeVisible();
      boxes.push(await boxOf(label));
    }
    for (const [first, second] of pairsOf(boxes)) {
      const isApart =
        first.y + first.height <= second.y ||
        second.y + second.height <= first.y;
      expect(isApart).toBe(true);
    }
  });

  test("every range shows every card and has no sideways scroll", async ({
    page,
  }) => {
    await visitEveryRange(page, PHONE.width);
  });
});
