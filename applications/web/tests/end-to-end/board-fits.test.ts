import { expect, type Locator, type Page } from "@playwright/test";
import { replaceBoardFits } from "@job-finder/database/board-fit-queries";
import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { insertSavedJob } from "@job-finder/database/saved-job-queries";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import {
  posting,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedFailedRead } from "./failed-reads.ts";
import { cardNamed, daysAgo, openJob, unreadCard } from "./job-page-screen.ts";
import { seedReadJob } from "./read-job-state.ts";
import { readingButtonIn, topCard } from "./replace-posting.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectSamePage,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  markPage,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { OUTSIDE_REQUESTS, writeFakeCompanyBoards } from "./test-server.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
const COMPANY = "Otterburn Labs";
const LONE_COMPANY = "Thistledown Apps";
const TITLE = "Web Engineer";
const LOCATION = "Remote, United States";
const NEWER_LINK = "https://boards.greenhouse.io/otterburnlabs/jobs/4000002";
const OLDER_LINK = "https://boards.greenhouse.io/otterburnlabs/jobs/4000003";
const HEADING = "Two jobs fit on the company's board";
const FAILED_LINE = "That job could not be read.";
const RED_LINE = "LinkedIn refused the page twice. No more tries.";
const SCORES_LINE = "Other jobs here scored 88 and 64.";
// Between two cards of the column.
const CARD_GAP = 8;

const FITS = [
  { url: NEWER_LINK, age: 2 },
  { url: OLDER_LINK, age: 9 },
];

// Long enough, at over 700 characters, to be read for what it asks.
const DESCRIPTION = "Build the lesson editor in React with TypeScript. ".repeat(
  15,
);

// An unread job that two jobs on its company's board fit.
function seedUnread(company = COMPANY): number {
  const { id } = seedFailedRead(
    posting({
      key: canonicalKey(company, TITLE),
      title: TITLE,
      company,
      location: LOCATION,
      url: `https://www.linkedin.com/jobs/view/${String(company.length)}/`,
    }),
    { error: siteAnsweredMessage(429) },
  );
  withDatabase((database) => {
    const fits = FITS.map(({ url, age }) => ({
      url,
      title: TITLE,
      company: "otterburnlabs",
      location: LOCATION,
      firstSeenAt: daysAgo(age),
    }));
    replaceBoardFits(database, id, fits, new Date());
  });
  return id;
}

function seedScoredJob(title: string, worthApplying: number): void {
  seedReadJob({
    key: canonicalKey(COMPANY, title),
    title,
    company: COMPANY,
    location: LOCATION,
    worthApplying,
  });
}

// The company's board has the newer job, and no other.
function listNewerJob(): void {
  writeFakeCompanyBoards([], {
    [NEWER_LINK]: {
      title: TITLE,
      company: "otterburnlabs",
      locationText: LOCATION,
      description: DESCRIPTION,
      postedAt: daysAgo(2),
    },
  });
}

function fitsCard(page: Page): Locator {
  return cardNamed(page, HEADING);
}

function fitRows(page: Page): Locator {
  return fitsCard(page).getByRole("listitem");
}

function readButtons(page: Page): Locator {
  return fitsCard(page).getByRole("button");
}

function pressRead(page: Page, row: number): Promise<void> {
  return fitRows(page).nth(row).getByRole("button").click();
}

function storedRow(id: number) {
  return withDatabase((database) => findOwnerListing(database, id));
}

function linkReads(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT status FROM task WHERE kind = 'read_owner_listing'")
      .all(),
  );
}

async function expectRow(
  page: Page,
  row: number,
  expected: { url: string; line: string },
): Promise<void> {
  const item = fitRows(page).nth(row);
  const link = item.getByRole("link", { name: TITLE, exact: true });
  await expect(link).toHaveAttribute("href", expected.url);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expect(item.locator("p")).toHaveText([TITLE, expected.line]);
  const button = item.getByRole("button", {
    name: "Read this one",
    exact: true,
  });

  const title = await boxOf(link);
  const press = await boxOf(button);
  const outer = await boxOf(fitsCard(page));
  expect(press.x).toBeGreaterThan(title.x + title.width);
  expect(press.x + press.width).toBeLessThanOrEqual(outer.x + outer.width);
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the jobs that fit an unread job, at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`its page has them under the unread card and above the other jobs, each with a link, a line and a button${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      const id = seedUnread();
      seedScoredJob("Product Engineer", 64);
      await openJob(page, id);

      await expect(fitsCard(page).getByRole("heading")).toHaveText(HEADING);
      const unread = await boxOf(unreadCard(page));
      const fits = await boxOf(fitsCard(page));
      const others = await boxOf(cardNamed(page, `Other jobs from ${COMPANY}`));
      expect([fits.x, others.x]).toEqual([unread.x, unread.x]);
      expect(fits.y - (unread.y + unread.height)).toBeCloseTo(CARD_GAP, 0);
      expect(others.y - (fits.y + fits.height)).toBeCloseTo(CARD_GAP, 0);
      await expect(fitRows(page)).toHaveCount(2);
      await expectRow(page, 0, {
        url: NEWER_LINK,
        line: `${LOCATION}, posted 2 days ago`,
      });
      await expectRow(page, 1, {
        url: OLDER_LINK,
        line: `${LOCATION}, posted 9 days ago`,
      });
      await expectNoSidewaysScroll(page, viewport.width);
    });

    test("its Unverified card names them before how the other jobs scored, or alone", async ({
      page,
    }) => {
      seedUnread();
      seedUnread(LONE_COMPANY);
      seedScoredJob("Senior Frontend Engineer", 88);
      seedScoredJob("Product Engineer", 64);
      await startSignedIn(page);
      await page.goto(UNVERIFIED_VIEW);
      const card = cards(page).filter({ hasText: COMPANY });
      const lone = cards(page).filter({ hasText: LONE_COMPANY });

      const words = card.getByText(`${HEADING}. ${SCORES_LINE}`, {
        exact: true,
      });
      await expect(words).toBeVisible();
      await expect(
        lone.getByText(`${HEADING}.`, { exact: true }),
      ).toBeVisible();
      const red = await boxOf(card.locator("p").filter({ hasText: RED_LINE }));
      expect((await boxOf(words)).y).toBeGreaterThan(red.y + red.height);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe("reading one of the jobs that fit", () => {
  test.use({ viewport: LAPTOP });

  test("reads the row it is pressed on, and the job leaves Unverified for Search with no reload @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    const id = seedUnread();
    listNewerJob();
    await openJob(page, id);
    await markPage(page);

    await pressRead(page, 0);

    await expect(readingButtonIn(fitRows(page).nth(0))).toBeDisabled();
    await expect(readButtons(page).nth(1)).toBeDisabled();
    await expect(readButtons(page).nth(1)).toHaveText("Read this one");
    await expect(page).toHaveURL(`/jobs/${String(id)}`);

    await runWorkerUntilIdle();

    await expect(
      topCard(page, TITLE).getByRole("link", { name: "Posting link" }),
    ).toHaveAttribute("href", NEWER_LINK);
    await expect(unreadCard(page)).toHaveCount(0);
    await expect(fitsCard(page)).toHaveCount(0);
    await expectSamePage(page);
    await page.goto("/");
    await expect(badgeOf(cardOf(page, TITLE))).toHaveText("88");
  });

  test("says that a job its board no longer has could not be read, with every button back and no row moved", async ({
    page,
  }) => {
    const id = seedUnread();
    listNewerJob();
    await openJob(page, id);
    const before = await boxOf(fitRows(page).nth(0));
    await markPage(page);

    await pressRead(page, 1);
    await expect(readingButtonIn(fitRows(page).nth(1))).toBeDisabled();
    await runWorkerUntilIdle();

    await expect(fitsCard(page).getByRole("status")).toHaveText(FAILED_LINE);
    await expectSamePage(page);
    await expect(readButtons(page)).toHaveText([
      "Read this one",
      "Read this one",
    ]);
    await expect(readButtons(page).nth(0)).toBeEnabled();
    await expect(readButtons(page).nth(1)).toBeEnabled();
    expect(await boxOf(fitRows(page).nth(0))).toEqual(before);
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`Read this one sends nothing for ${name} @smoke`, async ({ page }) => {
      const id = seedUnread();
      await openJob(page, id);

      const answered = await pressFromOrigin(page, origin, () =>
        pressRead(page, 0),
      );

      expect(answered).toBe(status);
      expect(storedRow(id)).toBeUndefined();
      expect(linkReads()).toEqual([]);
    });
  }

  test("Read this one without a session stores nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const id = seedUnread();
    await openJob(page, id);
    await forgetSession(page);

    await pressRead(page, 0);

    await expectSignInScreen(page);
    expect(storedRow(id)).toBeUndefined();
    expect(linkReads()).toEqual([]);
  });

  test("is not offered on a saved job, whose card has the rows alone", async ({
    page,
  }) => {
    const id = seedUnread();
    withDatabase((database) => insertSavedJob(database, id, daysAgo(0)));
    await openJob(page, id);

    await expect(fitRows(page)).toHaveCount(2);
    await expect(fitsCard(page).getByRole("link")).toHaveText([TITLE, TITLE]);
    await expect(readButtons(page)).toHaveCount(0);
  });
});
