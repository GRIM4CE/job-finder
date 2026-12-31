import { saveWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { expect, type Locator, type Page } from "@playwright/test";
import {
  curvePoints,
  expectSoftCurve,
  weekStartText,
  openRange,
  scale,
  seedLiveInterviews,
  WEEKS_BEFORE_THIS_ONE,
  weekButtons,
} from "./analytics-graph-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import { boxOf, LAPTOP, PHONE, startSignedIn } from "./screen-actions.ts";

const JET_BLACK = "rgb(32, 38, 43)";

function liveLine(page: Page): Locator {
  return page.getByTestId("weekly-columns-live-line");
}

function liveDot(page: Page): Locator {
  return page.getByTestId("weekly-columns-live-dot");
}

function liveLabel(page: Page): Locator {
  return page.getByTestId("weekly-columns-live-label");
}

async function centerOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await boxOf(locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the sentence, the buttons, the legend and the label tell the live interviews @smoke", async ({
    page,
  }) => {
    seedLiveInterviews();
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    await expect(
      page.getByText("2 interviews live now, down from 3 at the busiest."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Week of ${weekStartText(WEEKS_BEFORE_THIS_ONE)}: 3 sent, 3 interviews live, 0 rejections.`,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Week of ${weekStartText(WEEKS_BEFORE_THIS_ONE - 1)}: 0 sent, 2 interviews live, 0 rejections.`,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: `Week of ${weekStartText(0)}: 0 sent, 2 interviews live, 0 rejections.`,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Interviews live", { exact: true }),
    ).toBeVisible();
    await expect(liveLabel(page)).toHaveText("2 live");
    await expect(liveLabel(page)).toBeVisible();
    await expect(
      page.getByText("You reached 10 in 0 of 3 finished weeks."),
    ).toBeVisible();
  });

  test("a black line joins one point per week, ends in a dot at the middle of this week's column and is level with its count", async ({
    page,
  }) => {
    seedLiveInterviews();
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const path = liveLine(page).locator("path");
    await expect(path).toHaveCSS("stroke", JET_BLACK);
    await expect(path).toHaveCSS("stroke-width", "2px");
    await expectSoftCurve(path);
    expect(await curvePoints(path)).toHaveLength(26);

    await expect(liveDot(page)).toHaveCSS("background-color", JET_BLACK);
    const column = await boxOf(
      weekButtons(page).last().getByTestId("weekly-column"),
    );
    const dot = await centerOf(liveDot(page));
    expect(Math.abs(dot.x - (column.x + column.width / 2))).toBeLessThan(1);

    await expect(scale(page)).toHaveText(["0", "5", "10"]);
    const zero = await centerOf(scale(page).nth(0));
    const ten = await centerOf(scale(page).nth(2));
    const expectedY = zero.y - ((zero.y - ten.y) * 2) / 10;
    expect(Math.abs(dot.y - expectedY)).toBeLessThan(1.5);
  });

  test("the label and the goal's label stay apart when the count is the goal", async ({
    page,
  }) => {
    withDatabase((database) => {
      saveWeeklyGoal(database, 2);
    });
    seedLiveInterviews();
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    const goal = page.getByText("Goal 2", { exact: true });
    await expect(goal).toBeVisible();
    await expect(liveLabel(page)).toBeVisible();
    const goalBox = await boxOf(goal);
    const liveBox = await boxOf(liveLabel(page));
    const isApart =
      goalBox.y + goalBox.height <= liveBox.y ||
      liveBox.y + liveBox.height <= goalBox.y;
    expect(isApart).toBe(true);
  });
});

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the legend and the sentence tell the live interviews and the line has no label", async ({
    page,
  }) => {
    seedLiveInterviews();
    await startSignedIn(page);
    await openRange(page, "?range=six-months");

    await expect(
      page.getByText("Interviews live", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("2 interviews live now, down from 3 at the busiest."),
    ).toBeVisible();
    await expect(liveDot(page)).toBeVisible();
    await expect(liveLabel(page)).toBeHidden();
  });
});
