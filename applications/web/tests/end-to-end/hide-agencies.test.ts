import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  AGENCY_TITLE,
  FIRST_TITLE,
  SECOND_TITLE,
  seedHidingAgencies,
  seedOnlyAgencyMatches,
  seedThreeMatches,
  storedHidingAgencies,
} from "./agency-lists.ts";
import {
  cards,
  expectListOption,
  expectSectionEntry,
  expectShownList,
  expectTitles,
  LAPTOP,
  sortSelect,
  startSignedIn,
} from "./screen-actions.ts";
import {
  closeFilters,
  filtersButton,
  filtersMenu,
  hideAgenciesSwitch,
  listLink,
  openFilters,
} from "./filter-screen.ts";

const HIDDEN_LINE = "Jobs from agencies are hidden.";

test.describe("hiding agencies", () => {
  test.use({ viewport: LAPTOP });

  test("turns on from the menu, which stays open, and takes the agency's card out of the row, the menu and the sidebar @smoke", async ({
    page,
  }) => {
    seedThreeMatches();
    await startSignedIn(page);
    await expectShownList(page, "Matches 3");
    await expect(filtersButton(page)).toHaveAccessibleName("Filters");
    await expectTitles(page, [FIRST_TITLE, AGENCY_TITLE, SECOND_TITLE]);

    await openFilters(page);
    await expect(hideAgenciesSwitch(page)).not.toBeChecked();
    await hideAgenciesSwitch(page).click();

    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await expect(filtersMenu(page)).toBeVisible();
    await expect(listLink(page, "Matches 2")).toBeVisible();
    await expect(hideAgenciesSwitch(page)).toBeChecked();
    await expect(hideAgenciesSwitch(page)).toBeFocused();
    await expectShownList(page, "Matches 2");
    await expectTitles(page, [FIRST_TITLE, SECOND_TITLE]);
    await expectSectionEntry(page, "Search 2");
    await expect.poll(() => storedHidingAgencies()).toBe(true);
  });

  test("says No new jobs, that agencies are hidden and keeps the icon, with no sort and no first-run screen, when only agency jobs are left", async ({
    page,
  }) => {
    seedOnlyAgencyMatches();
    seedHidingAgencies(true);
    await startSignedIn(page);

    await expect(cards(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "No new jobs" }),
    ).toBeVisible();
    await expect(page.getByText("No postings yet")).toHaveCount(0);
    await expect(page.getByText(HIDDEN_LINE)).toBeVisible();
    await expectShownList(page, "Matches 0");
    await expect(filtersButton(page)).toBeVisible();
    await openFilters(page);
    await expect(filtersMenu(page)).toBeVisible();
    await expect(sortSelect(page)).toHaveCount(0);
    await hideAgenciesSwitch(page).click();
    await expect(page.getByText(HIDDEN_LINE)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
  });
});

test.describe("the menu", () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(async ({ page }) => {
    seedThreeMatches();
    await startSignedIn(page);
  });

  test("shuts on Escape, on a tap outside and on a second tap on the icon, and Escape leaves the focus on the icon", async ({
    page,
  }) => {
    await openFilters(page);
    await closeFilters(page);
    await expect(filtersButton(page)).toBeFocused();
    await expect(filtersButton(page)).toHaveAttribute("aria-expanded", "false");

    await openFilters(page);
    await page.getByRole("main").click({ position: { x: 5, y: 600 } });
    await expect(filtersMenu(page)).toBeHidden();

    await openFilters(page);
    await filtersButton(page).click();
    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("leaves the focus on the sort control when it is tapped with the menu open, and on the icon when a tap lands on nothing that takes focus", async ({
    page,
  }) => {
    await openFilters(page);
    await sortSelect(page).click();

    await expect(filtersMenu(page)).toBeHidden();
    await expect(sortSelect(page)).toBeFocused();

    await openFilters(page);
    await page.getByRole("main").click({ position: { x: 5, y: 600 } });

    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toBeFocused();
  });

  test("works with the keyboard alone: the icon opens it, Tab goes through the lists and the switch, Space turns it on with the focus kept, and Escape ends on the icon", async ({
    page,
  }) => {
    await filtersButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(filtersMenu(page)).toBeVisible();
    for (const name of ["Matches 3", "Unverified 0", "Low scores 0"]) {
      await page.keyboard.press("Tab");
      await expect(listLink(page, name)).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(hideAgenciesSwitch(page)).toBeFocused();

    await page.keyboard.press("Space");

    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await expect(hideAgenciesSwitch(page)).toBeChecked();
    await expect(hideAgenciesSwitch(page)).toBeFocused();
    await expect(filtersMenu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toBeFocused();
  });

  test("turns on when the label is tapped, not only the switch", async ({
    page,
  }) => {
    await openFilters(page);

    await filtersMenu(page).getByText("Hide agencies", { exact: true }).click();

    await expect(hideAgenciesSwitch(page)).toBeChecked();
    await expect.poll(() => storedHidingAgencies()).toBe(true);
  });

  test("is not a tab stop while it is shut", async ({ page }) => {
    await filtersButton(page).focus();

    await page.keyboard.press("Tab");

    const isInMenu = await page.evaluate(
      () => document.activeElement?.closest("#search-filters") !== null,
    );
    expect(isInMenu).toBe(false);
    await expectListOption(page, "Unverified 0");
  });
});
