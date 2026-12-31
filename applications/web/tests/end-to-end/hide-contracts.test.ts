import { insertContractMark } from "@job-finder/database/contract-queries";
import { readSearchSwitches } from "@job-finder/database/search-setting-queries";
import { expect } from "@playwright/test";
import {
  minutesAgo,
  seedCompanyAgency,
  test,
  withDatabase,
} from "./database-state.ts";
import {
  filtersButton,
  filtersMenu,
  hideAgenciesSwitch,
  hideContractsSwitch,
  listLink,
  openFilters,
} from "./filter-screen.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  cards,
  expectSectionEntry,
  expectShownList,
  expectSignInScreen,
  expectTitles,
  forgetSession,
  LAPTOP,
  pressFromOrigin,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const EMPLOYEE_TITLE = "Senior Product Engineer";
const CONTRACT_TITLE = "Six Month Frontend Engineer";
const AGENCY_TITLE = "Senior Engineer, Map Data";
const AGENCIES_LINE = "Jobs from agencies are hidden.";
const CONTRACTS_LINE = "Contract jobs are hidden.";
const LOW_SCORE = 40;

function storedSwitches() {
  return withDatabase((database) => readSearchSwitches(database));
}

function markContract(postingId: number): void {
  withDatabase((database) => {
    insertContractMark(database, {
      postingId,
      isContract: true,
      now: new Date().toISOString(),
    });
  });
}

function seedContractJob(key: string, title: string, worthApplying?: number) {
  const job = seedReadJob({
    key,
    title,
    company: "Copperline Maps",
    postedAt: minutesAgo(240),
    worthApplying,
  });
  markContract(job.id);
  return job;
}

// An employee's job over a contract job in Matches.
function seedTwoMatches(): void {
  seedReadJob({
    key: "harborlight|product",
    title: EMPLOYEE_TITLE,
    company: "Harborlight",
    postedAt: minutesAgo(180),
  });
  seedContractJob("copperline maps|frontend", CONTRACT_TITLE);
}

test.describe("hiding contracts", () => {
  test.use({ viewport: LAPTOP });

  test("takes the contract jobs out of Matches and the counts, shows the pin, stays on after a reload and brings them back when off @smoke", async ({
    page,
  }) => {
    seedTwoMatches();
    seedContractJob("copperline maps|low", "Low Contract Engineer", LOW_SCORE);
    await startSignedIn(page);
    await expectShownList(page, "Matches 2");
    await expect(filtersButton(page)).toHaveAccessibleName("Filters");
    await expectTitles(page, [EMPLOYEE_TITLE, CONTRACT_TITLE]);
    await openFilters(page);
    await expect(hideContractsSwitch(page)).not.toBeChecked();
    await expect(listLink(page, "Low scores 1")).toBeVisible();

    await hideContractsSwitch(page).click();

    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await expect(filtersButton(page).locator("span")).toHaveText("1");
    await expect(filtersMenu(page)).toBeVisible();
    await expect(listLink(page, "Matches 1")).toBeVisible();
    await expect(listLink(page, "Low scores 0")).toBeVisible();
    await expectShownList(page, "Matches 1");
    await expectTitles(page, [EMPLOYEE_TITLE]);
    await expectSectionEntry(page, "Search 1");
    await expect
      .poll(() => storedSwitches())
      .toEqual({ isHidingAgencies: false, isHidingContracts: true });

    await page.reload();

    await expectTitles(page, [EMPLOYEE_TITLE]);
    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await openFilters(page);
    await expect(hideContractsSwitch(page)).toBeChecked();
    await expect(hideAgenciesSwitch(page)).not.toBeChecked();

    await hideContractsSwitch(page).click();

    await expectTitles(page, [EMPLOYEE_TITLE, CONTRACT_TITLE]);
    await expectShownList(page, "Matches 2");
    await expect(listLink(page, "Low scores 1")).toBeVisible();
    await expectSectionEntry(page, "Search 2");
    await expect(filtersButton(page)).toHaveAccessibleName("Filters");
    await expect(filtersButton(page).locator("span")).toHaveCount(0);
  });

  test("counts both switches on the pin, turns one off with the other left on, and says both lines for a list left empty", async ({
    page,
  }) => {
    seedContractJob("copperline maps|frontend", CONTRACT_TITLE);
    const agency = seedReadJob({
      key: "lumen staffing|data",
      title: AGENCY_TITLE,
      company: "Lumen Staffing",
      postedAt: minutesAgo(300),
    });
    seedCompanyAgency(agency.id, true);
    await startSignedIn(page);
    await openFilters(page);

    await hideAgenciesSwitch(page).click();
    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await hideContractsSwitch(page).click();

    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 2 on");
    await expect(filtersButton(page).locator("span")).toHaveText("2");
    await expect(cards(page)).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "No new jobs" }),
    ).toBeVisible();
    await expect(page.getByText("No postings yet")).toHaveCount(0);
    await expect(page.getByRole("main").getByText(/ are hidden\.$/)).toHaveText(
      [AGENCIES_LINE, CONTRACTS_LINE],
    );

    await hideAgenciesSwitch(page).click();

    await expect(filtersButton(page)).toHaveAccessibleName("Filters, 1 on");
    await expect(hideContractsSwitch(page)).toBeChecked();
    await expectTitles(page, [AGENCY_TITLE]);
    await expect
      .poll(() => storedSwitches())
      .toEqual({ isHidingAgencies: false, isHidingContracts: true });
  });
});

test.describe("a change of Hide contracts that is refused", () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(async ({ page }) => {
    seedTwoMatches();
    await startSignedIn(page);
    await openFilters(page);
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing when it comes from ${name} @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, async () => {
        await hideContractsSwitch(page).click();
      });

      expect(answered).toBe(status);
      expect(storedSwitches().isHidingContracts).toBe(false);
      await expect(hideContractsSwitch(page)).not.toBeChecked();
      await expect(cards(page)).toHaveCount(2);
    });
  }

  test("changes nothing without a session, and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await forgetSession(page);

    await hideContractsSwitch(page).click();

    await expectSignInScreen(page);
    expect(storedSwitches().isHidingContracts).toBe(false);
  });

  test("changes nothing for a value that is not on or off @smoke", async ({
    page,
  }) => {
    let sent = "";
    await page.route(
      (url) => url.pathname === "/",
      async (route) => {
        const body = route.request().postData();
        if (route.request().method() !== "POST" || body === null) {
          await route.fallback();
          return;
        }
        sent = body.replace(/(isHidingContracts"\r\n\r\n)on/, "$1maybe");
        await route.continue({ postData: sent });
      },
    );
    const answered = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );

    await hideContractsSwitch(page).click();
    await answered;

    expect(sent).toContain("maybe");
    expect(storedSwitches().isHidingContracts).toBe(false);
    await expect(hideContractsSwitch(page)).not.toBeChecked();
    await expect(cards(page)).toHaveCount(2);
  });
});
