import { expect, type Locator, type Page } from "@playwright/test";
import {
  posting,
  seedCompanyAgency,
  seedListingIndustry,
  seedProfileVersion,
  seedPostingToFilter,
  test,
  withDatabase,
} from "./database-state.ts";
import { detailsCard } from "./job-page-screen.ts";
import { seedReadJob } from "./read-job-state.ts";
import { cardOf } from "./score-screen.ts";
import {
  expectShownList,
  LAPTOP,
  modelSpend,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";

const COMPANY = "Lumen Staffing";
const KEY = "lumen staffing";
const MARKED_TITLE = "Scheduling Engineer";
const INDUSTRY = "Software";
const OUR_CLIENT = "Our client, a freight company, needs an engineer.";

// "Software" does not settle the check, so only the description can mark a job.
function seedJob(title: string, description: string) {
  const row = seedPostingToFilter(
    posting({
      key: `${KEY}|${title}`,
      title,
      company: COMPANY,
      location: "Remote",
    }),
    "Remote",
    description,
  );
  seedListingIndustry(row.id, INDUSTRY);
  return row;
}

function agencySelect(page: Page): Locator {
  return detailsCard(page).getByRole("combobox", {
    name: "Agency",
    exact: true,
  });
}

// The row's name and its count run together in its text.
function agenciesCheckedRow(page: Page): Locator {
  return modelSpend(page)
    .locator("div")
    .filter({ hasText: /^Agencies checked\d+$/ });
}

function storedChoices(): unknown[] {
  return withDatabase((database) =>
    database.prepare("SELECT company_key, is_agency FROM company_agency").all(),
  );
}

async function openJobFromSearch(page: Page, title: string): Promise<void> {
  await page.goto("/");
  await cardOf(page, title).getByRole("heading", { level: 2 }).click();
  await expect(agencySelect(page)).toBeVisible();
}

test.describe("the app's agency mark", () => {
  test.use({ viewport: LAPTOP });

  test("marks a job that says 'our client', shows it as Yes on its page and counts the check in Settings @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    seedJob(MARKED_TITLE, OUR_CLIENT);
    await startSignedIn(page);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expectShownList(page, "Matches 1");
    const card = cardOf(page, MARKED_TITLE);
    await expect(
      card.getByText(`${COMPANY} (agency), Remote`, { exact: true }),
    ).toBeVisible();
    await expect(card.getByText(INDUSTRY)).toHaveCount(0);
    await openJobFromSearch(page, MARKED_TITLE);
    await expect(agencySelect(page)).toHaveValue("yes");
    expect(storedChoices()).toEqual([]);
    await page.goto("/settings");
    await expect(agenciesCheckedRow(page)).toHaveText("Agencies checked1");
  });

  test("shows the score's company label after the mark on an agency's Search card", async ({
    page,
  }) => {
    const { id } = seedReadJob({
      key: "labeled-agency",
      title: MARKED_TITLE,
      company: COMPANY,
      industry: INDUSTRY,
      companyLabel: "Telehealth platform",
    });
    seedCompanyAgency(id, true);
    await startSignedIn(page);

    await expect(
      cardOf(page, MARKED_TITLE).getByText(
        `${COMPANY} (agency), Telehealth platform, Remote`,
        { exact: true },
      ),
    ).toBeVisible();
  });
});
