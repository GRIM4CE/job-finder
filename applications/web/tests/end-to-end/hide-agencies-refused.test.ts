import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { seedThreeMatches, storedHidingAgencies } from "./agency-lists.ts";
import {
  cards,
  expectSignInScreen,
  forgetSession,
  expectShownList,
  LAPTOP,
  pressFromOrigin,
  seedJobWithStatus,
  sortSelect,
  startSignedIn,
} from "./screen-actions.ts";
import {
  filtersButton,
  filtersMenu,
  hideAgenciesSwitch,
  openFilters,
} from "./filter-screen.ts";
import { OTHER_SITE_ORIGIN, OUTSIDE_REQUESTS } from "./test-server.ts";

test.describe("a change that is refused", () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(async ({ page }) => {
    seedThreeMatches();
    await startSignedIn(page);
    await openFilters(page);
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing when it comes from ${name}, and the switch is back where it was without a reload @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, async () => {
        await hideAgenciesSwitch(page).click();
      });

      expect(answered).toBe(status);
      expect(storedHidingAgencies()).toBe(false);
      await expect(hideAgenciesSwitch(page)).not.toBeChecked();
      await expect(filtersButton(page)).toHaveAccessibleName("Filters");
      await expectShownList(page, "Matches 3");
      await expect(cards(page)).toHaveCount(3);
      await expect(filtersMenu(page)).toBeVisible();
    });
  }

  test("without a session changes nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await forgetSession(page);

    await hideAgenciesSwitch(page).click();

    await expectSignInScreen(page);
    expect(storedHidingAgencies()).toBe(false);
  });

  test("puts the switch back to on when turning it off is refused", async ({
    page,
  }) => {
    await hideAgenciesSwitch(page).click();
    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");

    await pressFromOrigin(page, OTHER_SITE_ORIGIN, async () => {
      await hideAgenciesSwitch(page).click();
    });

    await expect.poll(() => storedHidingAgencies()).toBe(true);
    await expect(hideAgenciesSwitch(page)).toBeChecked();
    await expect(cards(page)).toHaveCount(2);
  });

  test("changes nothing for a value that is not on or off", async ({
    page,
  }) => {
    const isSiteAddress = (url: URL) => url.pathname === "/";
    await page.route(isSiteAddress, async (route) => {
      const body = route.request().postData();
      if (route.request().method() !== "POST" || body === null) {
        await route.fallback();
        return;
      }
      await route.continue({
        postData: body.replace(/(isHidingAgencies"\r\n\r\n)on/, "$1maybe"),
      });
    });

    const answered = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await hideAgenciesSwitch(page).click();
    await answered;

    expect(storedHidingAgencies()).toBe(false);
    await expect(hideAgenciesSwitch(page)).not.toBeChecked();
    await expect(cards(page)).toHaveCount(3);
  });

  test("follows three presses in a row and ends on the last", async ({
    page,
  }) => {
    const PRESSES = 3;
    let answers = 0;
    page.on("response", (response) => {
      if (response.request().method() === "POST") {
        answers += 1;
      }
    });

    await hideAgenciesSwitch(page).click();
    await expect(hideAgenciesSwitch(page)).toBeChecked();
    await hideAgenciesSwitch(page).click();
    await expect(hideAgenciesSwitch(page)).not.toBeChecked();
    await hideAgenciesSwitch(page).click();
    await expect.poll(() => answers).toBe(PRESSES);

    expect(storedHidingAgencies()).toBe(true);
    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await expect(hideAgenciesSwitch(page)).toBeChecked();
  });
});

test.describe("the row over Applied", () => {
  test.use({ viewport: LAPTOP });

  test("has only the sort control, with no border", async ({ page }) => {
    seedJobWithStatus("harborlight|applied", "applied");
    seedJobWithStatus("copperline maps|applied", "applied");
    await startSignedIn(page);
    await page.goto("/?view=applied");

    await expect(filtersButton(page)).toHaveCount(0);
    await expect(sortSelect(page)).toHaveCSS("border-top-width", "0px");
    await expect(
      page.getByRole("main").getByRole("combobox", { name: "Sort" }),
    ).toHaveCount(1);
    await expect(
      page
        .getByRole("main")
        .locator("p")
        .filter({ hasText: /^\w+ \d+$/ }),
    ).toHaveCount(0);
  });
});
