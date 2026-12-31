import { expect, type Locator, type Page } from "@playwright/test";
import {
  posting,
  seedCompanyAgency,
  seedPostings,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  detailsCard,
  factValue,
  headerCard,
  openJob,
  seedFullJob,
} from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import {
  boxOf,
  expectSignInScreen,
  forgetSession,
  jobTab,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";
import { OTHER_SITE_ORIGIN, OUTSIDE_REQUESTS } from "./test-server.ts";

const COMPANY = "Lumen Staffing";
const KEY = "lumen staffing";
const OTHER_TITLE = "Design Engineer";
const SAVED_TITLE = "Platform Engineer";
const UNREAD_TITLE = "Unread Engineer";
const AGENCY_LINE = `${COMPANY} (agency), Remote`;
const CONTROL_COLOR = "rgb(32, 38, 43)";
const MEDIUM_WEIGHT = "500";
const SAME_PLACE_TOLERANCE = 1;

type StoredChoice = { company_key: string; is_agency: number };

function storedChoices(): StoredChoice[] {
  return withDatabase(
    (database) =>
      database
        .prepare("SELECT company_key, is_agency FROM company_agency")
        .all() as StoredChoice[],
  );
}

function agencySelect(page: Page): Locator {
  return detailsCard(page).getByRole("combobox", {
    name: "Agency",
    exact: true,
  });
}

// The job on whose page the choice is made, and others of the company in every
// list that has a card, and one of another company.
function seedCompany() {
  const page = seedFullJob({
    key: `${KEY}|scheduling`,
    company: COMPANY,
    industry: "Staffing and Recruiting",
    isSaved: false,
  });
  const other = seedReadJob({
    key: `${KEY}|design`,
    title: OTHER_TITLE,
    company: COMPANY,
    industry: "Staffing and Recruiting",
  });
  const saved = seedReadJob({
    key: `${KEY}|platform`,
    title: SAVED_TITLE,
    company: COMPANY,
    industry: "Staffing and Recruiting",
    isSaved: true,
  });
  const [unread] = seedPostings(
    [
      posting({
        key: `${KEY}|unread`,
        title: UNREAD_TITLE,
        company: COMPANY,
        location: "Remote",
      }),
    ],
    "missing",
  );
  seedReadJob({
    key: "harborlight|designer",
    title: "Designer",
    company: "Harborlight",
    industry: "Healthcare software",
  });
  return { page, other, saved, unread };
}

async function pickAgency(page: Page, label: "Yes" | "No"): Promise<void> {
  const saved = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await agencySelect(page).selectOption({ label });
  await saved;
}

async function expectColorAndWeight(word: Locator): Promise<void> {
  await expect(word).toHaveCSS("color", CONTROL_COLOR);
  await expect(word).toHaveCSS("font-weight", MEDIUM_WEIGHT);
}

test.describe("the agency choice", () => {
  test.use({ viewport: LAPTOP });

  test("reads No, and after Yes keeps the tab, shows the company with the word and reads Yes after a reload @smoke", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    await openJob(page, job.id, "?tab=description");
    const address = page.url();
    await expect(agencySelect(page)).toHaveValue("no");
    await expect(headerCard(page).getByText(COMPANY)).toHaveText(COMPANY);
    expect(storedChoices()).toEqual([]);

    await agencySelect(page).selectOption({ label: "Yes" });

    await expect(
      headerCard(page).getByText(`${COMPANY} (agency)`),
    ).toBeVisible();
    await expect(agencySelect(page)).toHaveValue("yes");
    expect(page.url()).toBe(address);
    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(storedChoices()).toEqual([{ company_key: KEY, is_agency: 1 }]);
    await page.reload();
    await expect(agencySelect(page)).toHaveValue("yes");
    await expect(
      headerCard(page).getByText(`${COMPANY} (agency)`),
    ).toBeVisible();
  });

  test("puts the word in place of the industry on a card in Matches, Saved and Unverified, and not on another company's", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    seedCompanyAgency(job.id, true);
    await startSignedIn(page);

    const matches = cardOf(page, OTHER_TITLE);
    await expect(matches.getByText(AGENCY_LINE, { exact: true })).toBeVisible();
    await expect(matches.getByText("Staffing and Recruiting")).toHaveCount(0);
    await expectColorAndWeight(matches.getByText("(agency)"));
    await expect(cardOf(page, "Designer").getByText("(agency)")).toHaveCount(0);
    await expect(
      cardOf(page, "Designer").getByText(
        "Harborlight, Healthcare software, Remote",
      ),
    ).toBeVisible();

    await page.goto("/?view=saved");
    await expect(
      cardOf(page, SAVED_TITLE).getByText(AGENCY_LINE, { exact: true }),
    ).toBeVisible();

    await page.goto("/?view=unverified");
    await expect(
      cardOf(page, UNREAD_TITLE).getByText(`${COMPANY} (agency), Remote`, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(cardOf(page, UNREAD_TITLE).getByText(/^Posted /)).toHaveCount(
      0,
    );
  });

  test("is as wide as its text, plain, and lines up with the values above it", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    await openJob(page, job.id);
    const select = agencySelect(page);

    await expect(select).toHaveCSS("border-top-width", "0px");
    await expect(select).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(select).toHaveCSS("font-size", "14px");
    await expect(select).toHaveCSS("font-weight", MEDIUM_WEIGHT);
    await expect(select).toHaveCSS("color", CONTROL_COLOR);
    const box = await boxOf(select);
    const location = await boxOf(factValue(page, "Location"));
    expect(Math.abs(box.x - location.x)).toBeLessThanOrEqual(
      SAME_PLACE_TOLERANCE,
    );
    expect(box.width).toBeLessThan(60);
  });
});

test.describe("the dropdowns of a saved job's page on a phone", () => {
  test.use({ viewport: PHONE });

  test("have 16px text, so that an iPhone does not zoom, and the status one keeps its size", async ({
    page,
  }) => {
    const { saved } = seedCompany();
    await openJob(page, saved.id);
    const status = statusSelect(page);

    await expect(status).toHaveCSS("font-size", "16px");
    await expect(status).toHaveCSS("width", "144px");
    await expect(status).toHaveCSS("height", "32px");
    await expect(agencySelect(page)).toHaveCSS("font-size", "16px");
  });
});

test.describe("a pick that is refused", () => {
  test.use({ viewport: LAPTOP });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing when it comes from ${name} @smoke`, async ({
      page,
    }) => {
      const { page: job } = seedCompany();
      await openJob(page, job.id);

      const answered = await pressFromOrigin(page, origin, async () => {
        await agencySelect(page).selectOption({ label: "Yes" });
      });

      expect(answered).toBe(status);
      expect(storedChoices()).toEqual([]);
    });
  }

  test("changes nothing without a session, and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    await openJob(page, job.id);
    await forgetSession(page);

    await agencySelect(page).selectOption({ label: "Yes" });

    await expectSignInScreen(page);
    expect(storedChoices()).toEqual([]);
  });

  test("shows the stored choice when the save did not happen", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    seedCompanyAgency(job.id, true);
    await openJob(page, job.id);

    await pressFromOrigin(page, OTHER_SITE_ORIGIN, async () => {
      await agencySelect(page).selectOption({ label: "No" });
    });

    await page.reload();
    await expect(agencySelect(page)).toHaveValue("yes");
    expect(storedChoices()).toEqual([{ company_key: KEY, is_agency: 1 }]);
  });

  test("changes nothing for a value that is not Yes or No", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    seedCompanyAgency(job.id, true);
    await openJob(page, job.id);
    await agencySelect(page)
      .locator("option", { hasText: "No" })
      .evaluate((option: HTMLOptionElement) => {
        option.value = "maybe";
      });

    await pickAgency(page, "No");

    await page.reload();
    await expect(agencySelect(page)).toHaveValue("yes");
    expect(storedChoices()).toEqual([{ company_key: KEY, is_agency: 1 }]);
  });

  test("changes nothing for a posting that does not exist", async ({
    page,
  }) => {
    const { page: job } = seedCompany();
    seedCompanyAgency(job.id, true);
    await openJob(page, job.id);
    await detailsCard(page)
      .locator('input[name="postingId"]')
      .evaluate((input: HTMLInputElement) => {
        input.value = "999999";
      });

    await pickAgency(page, "No");

    await page.reload();
    await expect(agencySelect(page)).toHaveValue("yes");
    expect(storedChoices()).toEqual([{ company_key: KEY, is_agency: 1 }]);
  });
});
