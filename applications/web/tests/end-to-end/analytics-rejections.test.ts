import {
  dayStartsEndingThisWeek,
  daysIntoWeek,
} from "@job-finder/database/application-counts";
import {
  calendarDateText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  curvePoints,
  DAY_LABELS,
  expectSoftCurve,
  weekStartText,
  openRange,
  scale,
  seedRejections,
  WEEKS_BEFORE_THIS_ONE,
  wednesdayAt,
  weekButtons,
} from "./analytics-graph-screen.ts";
import { seedApplicationHistory, test } from "./database-state.ts";
import { boxOf, LAPTOP, startSignedIn } from "./screen-actions.ts";

const RED = "rgb(165, 40, 0)";
const SIX_MONTH_WEEK_COUNT = 26;
const YEAR_WEEK_COUNT = 52;
const DAYS_PER_WEEK = 7;
const OLD_APPLICATION_WEEKS = 10;

function seedRejectionsToday(): void {
  const at = new Date().toISOString();
  seedApplicationHistory([
    { status: "applied", at },
    { status: "rejected", at },
  ]);
  seedApplicationHistory([
    { status: "applied", at },
    { status: "interviewing", at },
    { status: "rejected", at },
  ]);
}

// Three jobs applied to long ago and rejected today: nothing sent, nothing
// live, so only the rejections set the top of the scale.
function seedOldApplicationsRejectedToday(): void {
  for (let count = 0; count < 3; count += 1) {
    seedApplicationHistory([
      {
        status: "applied",
        at: wednesdayAt(OLD_APPLICATION_WEEKS, "09:00"),
      },
      { status: "rejected", at: new Date().toISOString() },
    ]);
  }
}

function rejectionsPath(page: Page): Locator {
  return page.getByTestId("weekly-columns-rejections-line").locator("path");
}

function legendEntry(page: Page): Locator {
  return page
    .getByRole("listitem")
    .filter({ has: page.getByText("Rejections", { exact: true }) });
}

async function expectLegendSample(page: Page): Promise<void> {
  const entry = legendEntry(page);
  await expect(entry).toBeVisible();
  const sample = entry.locator("span").first();
  await expect(sample).toHaveCSS("background-color", RED);
  await expect(sample).toHaveCSS("height", "2px");
  await expect(sample).toHaveCSS("width", "16px");
}

async function expectNoRow(page: Page): Promise<void> {
  await expect(page.getByTestId("weekly-columns-rejections")).toHaveCount(0);
  await expect(page.getByTestId("weekly-columns-rejections-word")).toHaveCount(
    0,
  );
  await expect(page.getByText("Rejections, under each week")).toHaveCount(0);
  await expect(page.getByText("Rejections, under each day")).toHaveCount(0);
}

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("a week with rejections says them in its button and has a point on the red line, level with its count", async ({
    page,
  }) => {
    seedRejections();
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const weekIndex = SIX_MONTH_WEEK_COUNT - 1 - WEEKS_BEFORE_THIS_ONE;
    await expect(
      page.getByRole("button", {
        name: `Week of ${weekStartText(WEEKS_BEFORE_THIS_ONE)}: 2 sent, 1 interview live, 2 rejections (1 after an interview).`,
      }),
    ).toBeVisible();
    const path = rejectionsPath(page);
    await expect(path).toHaveCSS("stroke", RED);
    await expect(path).toHaveCSS("stroke-width", "2px");
    await expect(path).toHaveCSS("stroke-dasharray", "none");
    await expect(path).toHaveCSS("fill", "none");
    await expectSoftCurve(path);
    const points = await curvePoints(path);
    expect(points).toHaveLength(SIX_MONTH_WEEK_COUNT);
    expect(points[weekIndex]).toBe(`${String(weekIndex + 0.5)},80`);
    expect(points[0]).toBe("0.5,100");
    await expect(scale(page)).toHaveText(["0", "5", "10"]);
    await expectLegendSample(page);
    await expectNoRow(page);
    const isRedFirst = await page
      .getByTestId("weekly-columns-rejections-line")
      .evaluate(
        (red) =>
          red.nextElementSibling?.getAttribute("data-testid") ===
          "weekly-columns-live-line",
      );
    expect(isRedFirst).toBe(true);
  });

  test("the 2 weeks range puts today's rejections at today's point and no point after it", async ({
    page,
  }) => {
    seedRejectionsToday();
    await startSignedIn(page);
    await openRange(page, "");

    const now = new Date();
    const today = daysIntoWeek(now, serverTimeZone());
    const todayIndex = DAYS_PER_WEEK + today;
    const dayStart =
      dayStartsEndingThisWeek(2, now, serverTimeZone())[todayIndex] ?? "";
    await expect(
      page.getByRole("button", {
        name: `${DAY_LABELS[today]} ${calendarDateText(dayStart)}: 2 sent, 1 interview live, 2 rejections (1 after an interview).`,
      }),
    ).toBeVisible();
    const points = await curvePoints(rejectionsPath(page));
    expect(points).toHaveLength(todayIndex + 1);
    expect(points[todayIndex]).toBe(`${String(todayIndex + 0.5)},0`);
    await expectLegendSample(page);
    await expectNoRow(page);
  });

  test("the top of the scale takes in the rejections", async ({ page }) => {
    seedOldApplicationsRejectedToday();
    await startSignedIn(page);
    await openRange(page, "");

    await expect(scale(page)).toHaveText(["0", "2", "4"]);
    const todayIndex =
      DAYS_PER_WEEK + daysIntoWeek(new Date(), serverTimeZone());
    const points = await curvePoints(rejectionsPath(page));
    expect(points[todayIndex]).toBe(`${String(todayIndex + 0.5)},25`);
  });

  test("the line has one point per week on the Year range", async ({
    page,
  }) => {
    seedRejections();
    await startSignedIn(page);
    await openRange(page, "?range=year");

    const points = await curvePoints(rejectionsPath(page));
    expect(points).toHaveLength(YEAR_WEEK_COUNT);
    const field = await boxOf(
      page.getByTestId("weekly-columns-rejections-line"),
    );
    const last = await boxOf(weekButtons(page).last());
    expect(
      Math.abs(field.x + field.width - (last.x + last.width)),
    ).toBeLessThan(1);
  });
});
