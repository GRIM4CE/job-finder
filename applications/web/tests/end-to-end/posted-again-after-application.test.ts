import { expect, type Locator, type Page } from "@playwright/test";
import {
  shortDateText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { test, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { cardNamed, seedMovedJob, type Move } from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSectionEntry,
  LAPTOP,
  moveFirstJob,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { copyAlertEmails } from "./test-server.ts";

const LINKEDIN_ALERT = "linkedin-job-alert.eml";
const TITLE = "Design Engineer, Design Systems";
const COMPANY = "Northwind Labs";
const KEY = "northwind labs|design engineer design systems";
const ALERT_LINK = "https://www.linkedin.com/jobs/view/9000000001/";
const EARLIER_LINK = "https://www.linkedin.com/jobs/view/9000000099/";
const LATER_LINK = "https://www.linkedin.com/jobs/view/9000000098/";
const APPLIED_DAYS = 40;
const ENDED_DAYS = 10;
const DESCRIPTION = "Build the tools that city planners use.";
const FAINT_GRAY = "rgb(127, 136, 144)";

const NO_RESPONSE: readonly Move[] = [
  ["applied", APPLIED_DAYS],
  ["no_response", ENDED_DAYS],
];

function seedEarlier(address: string, moves: readonly Move[]) {
  return seedMovedJob(
    { key: KEY, title: TITLE, company: COMPANY, address },
    moves,
  );
}

function dayOfMove(status: string, postingId: number): string {
  const row = withDatabase((database) =>
    database
      .prepare(
        `SELECT status_event.at FROM status_event
           JOIN saved_job ON saved_job.id = saved_job_id
          WHERE posting_id = ? AND to_status = ?
          ORDER BY status_event.id DESC LIMIT 1`,
      )
      .get(postingId, status),
  ) as { at: string };
  return shortDateText(row.at, serverTimeZone());
}

async function readLinkedinAlert(page: Page): Promise<void> {
  seedConnectedGmail();
  await startSignedIn(page);
  copyAlertEmails([LINKEDIN_ALERT]);
  await runWorkerUntilIdle();
  await page.goto("/");
}

async function showReturnedJob(page: Page): Promise<number> {
  const row = seedReadJob({
    key: KEY,
    title: TITLE,
    company: COMPANY,
    address: ALERT_LINK,
  });
  await startSignedIn(page);
  await page.goto("/");
  return row.id;
}

async function gapBetween(upper: Locator, lower: Locator): Promise<number> {
  const upperBox = await boxOf(upper);
  const lowerBox = await boxOf(lower);
  return lowerBox.y - (upperBox.y + upperBox.height);
}

function returned(page: Page) {
  return cardOf(page, TITLE);
}

test.describe(`a job posted again after its application ended, at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("comes back to Matches with the date it was applied to, and Closed keeps the earlier job @smoke", async ({
    page,
  }) => {
    const earlier = seedEarlier(EARLIER_LINK, NO_RESPONSE);

    await readLinkedinAlert(page);

    await expect(returned(page)).toHaveCount(1);
    await expect(
      returned(page).getByText(
        `Posted again. You applied on ${dayOfMove("applied", earlier.id)} and got no response.`,
      ),
    ).toBeVisible();
    await expect(returned(page).getByRole("link")).toHaveCount(2);
    await expectNoSidewaysScroll(page, LAPTOP.width);

    await page.goto("/?view=closed");
    await expect(returned(page)).toHaveCount(1);
    await expect(returned(page).getByText(/Posted again/)).toHaveCount(0);
  });

  test("has the earlier job on its page, as a link with the dates of the application", async ({
    page,
  }) => {
    const earlier = seedEarlier(EARLIER_LINK, NO_RESPONSE);
    const returnedId = await showReturnedJob(page);
    await page.goto(`/jobs/${String(returnedId)}`);
    const card = cardNamed(page, "You applied here");

    const entry = card.getByRole("listitem");
    await expect(entry).toHaveCount(1);
    await expect(entry.getByRole("link")).toHaveText(TITLE);
    await expect(entry).toContainText(
      `Applied ${dayOfMove("applied", earlier.id)}`,
    );
    await expect(entry).toContainText("No response after applying,");
    await expectNoSidewaysScroll(page, LAPTOP.width);

    await entry.getByRole("link").click();
    await expect(page).toHaveURL(`/jobs/${String(earlier.id)}`);
    await expect(cardNamed(page, "You applied here")).toHaveCount(0);
  });

  test("has no line once it is saved and applied to, and the earlier job's page lists it", async ({
    page,
  }) => {
    const earlier = seedEarlier(EARLIER_LINK, NO_RESPONSE);
    const returnedId = await showReturnedJob(page);

    await returned(page)
      .getByRole("button", { name: "Save", exact: true })
      .click();
    await expect(returned(page)).toHaveCount(0);
    await page.goto("/?view=saved");
    await expect(returned(page)).toHaveCount(1);
    await expect(page.getByText(/Posted again/)).toHaveCount(0);
    await moveFirstJob(page, "saved", "Applied");

    await page.goto("/?view=applied");
    await expect(returned(page)).toHaveCount(1);
    await expect(page.getByText(/Posted again/)).toHaveCount(0);
    await expectSectionEntry(page, "Applied 1");
    await expectSectionEntry(page, "Closed 1");

    await page.goto(`/jobs/${String(earlier.id)}`);
    const entry = cardNamed(page, "You applied here").getByRole("listitem");
    await expect(entry).toHaveCount(1);
    await expect(entry.getByRole("link")).toHaveAttribute(
      "href",
      `/jobs/${String(returnedId)}`,
    );
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });

  test("shows the two lines as one small gray block, apart from the company and the description", async ({
    page,
  }) => {
    seedEarlier(EARLIER_LINK, NO_RESPONSE);
    seedMovedJob(
      {
        key: "northwind labs|platform engineer",
        title: "Platform Engineer",
        company: COMPANY,
      },
      [["applied", 6]],
    );
    seedReadJob({
      key: KEY,
      title: TITLE,
      company: COMPANY,
      address: LATER_LINK,
      summary: DESCRIPTION,
    });
    await startSignedIn(page);
    await page.goto("/");

    const card = returned(page);
    const again = card.getByText(/^Posted again\./);
    const live = card.getByText(/^You applied to Platform Engineer here/);
    for (const text of [again, live, live.getByRole("link")]) {
      await expect(text).toHaveCSS("font-size", "12px");
      await expect(text).toHaveCSS("color", FAINT_GRAY);
    }
    await expect(again).toBeVisible();
    await expect(live).toBeVisible();
    expect(await gapBetween(again, live)).toBeGreaterThanOrEqual(0);
    expect(await gapBetween(again, live)).toBeLessThanOrEqual(2);
    const company = card.getByText(`${COMPANY}, `);
    expect(await gapBetween(company, again)).toBeGreaterThanOrEqual(10);
    const description = card.getByText(DESCRIPTION);
    expect(await gapBetween(live, description)).toBeGreaterThanOrEqual(10);
  });
});
