import { expect, type Page } from "@playwright/test";
import { readWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { test, withDatabase } from "./database-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  field,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const GOAL_LABEL = "Applications a week";

function weeklyGoal(page: Page) {
  return page.getByRole("region", { name: "Weekly goal", exact: true });
}

async function isGoalValid(page: Page): Promise<boolean> {
  return field(page, GOAL_LABEL).evaluate(
    (element) => (element as HTMLInputElement).validity.valid,
  );
}

for (const [name, viewport] of [
  ["laptop", LAPTOP],
  ["phone", PHONE],
] as const) {
  test.describe(`Settings, Weekly goal, at the ${name} width`, () => {
    test.use({ viewport });

    test("the label, the field and Save share one row, and the field is as tall as the button", async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/settings");

      const label = await boxOf(
        weeklyGoal(page).getByText("Applications a week", { exact: true }),
      );
      const control = await boxOf(field(page, GOAL_LABEL));
      const button = await boxOf(saveButton(weeklyGoal(page)));

      for (const box of [label, control, button]) {
        expect(box.y).toBeLessThan(control.y + control.height);
        expect(box.y + box.height).toBeGreaterThan(control.y);
      }
      expect(label.x + label.width).toBeLessThanOrEqual(control.x);
      expect(control.x + control.width).toBeLessThanOrEqual(button.x);
      expect(Math.abs(control.height - button.height)).toBeLessThanOrEqual(1);
    });
  });
}

test.describe("Settings, Weekly goal, the field on a phone", () => {
  test.use({ viewport: PHONE });

  test("has 16px text, so that an iPhone does not zoom, and room for two digits", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    await expect(field(page, GOAL_LABEL)).toHaveCSS("font-size", "16px");
    await expect(field(page, GOAL_LABEL)).toHaveCSS("width", "80px");
  });
});

test.describe("Settings, Weekly goal, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("a saved 7 stays in the field after a reload, and Analytics judges the week by it @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    await field(page, GOAL_LABEL).fill("7");
    await saveButton(weeklyGoal(page)).click();
    await expect(field(page, GOAL_LABEL)).toHaveValue("7");
    // The attribute changes once the save's refresh has remounted the form.
    await expect(field(page, GOAL_LABEL)).toHaveAttribute("value", "7");
    await page.reload();

    await expect(field(page, GOAL_LABEL)).toHaveValue("7");
    await page.goto("/analytics");
    await expect(page.getByText("0 of 7 applications sent")).toBeVisible();
    await expect(
      page.getByRole("meter", { name: "Applications this week" }),
    ).toHaveAttribute("aria-valuemax", "7");
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });

  test("0 and 100 leave the field invalid and the stored goal unchanged", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/settings");

    for (const refused of ["0", "100"]) {
      await field(page, GOAL_LABEL).fill(refused);
      await saveButton(weeklyGoal(page)).click();
      expect(await isGoalValid(page)).toBe(false);
      await page.reload();
      await expect(field(page, GOAL_LABEL)).toHaveValue("10");
    }
  });
});

test.describe("Save, sent from outside", () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    await field(page, GOAL_LABEL).fill("7");
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, () =>
        saveButton(weeklyGoal(page)).click(),
      );

      expect(answered).toBe(status);
      expect(withDatabase(readWeeklyGoal)).toBe(10);
    });
  }

  test("without a session saves nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await forgetSession(page);

    await saveButton(weeklyGoal(page)).click();

    await expectSignInScreen(page);
    expect(withDatabase(readWeeklyGoal)).toBe(10);
  });
});
