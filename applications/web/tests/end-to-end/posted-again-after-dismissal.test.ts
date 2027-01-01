import { expect, type Page } from "@playwright/test";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { test, withDatabase } from "./database-state.ts";
import { daysAgo, seedMovedJob } from "./job-page-screen.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { cardOf } from "./score-screen.ts";
import {
  dismissCard,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { copyAlertEmails } from "./test-server.ts";

const LINKEDIN_ALERT = "linkedin-job-alert.eml";
const TITLE = "Design Engineer, Design Systems";
const COMPANY = "Northwind Labs";
const KEY = "northwind labs|design engineer design systems";
const EARLIER_LINK = "https://www.linkedin.com/jobs/view/9000000099/";
const APPLIED_LINK = "https://www.linkedin.com/jobs/view/9000000097/";
const RETURNED_LINK = "https://www.linkedin.com/jobs/view/9000000098/";
const OTHER_TITLE_IN_ALERT = "Project Engineer";
const DISMISSED_DAYS = 40;

function seedDismissed() {
  return seedMovedJob(
    { key: KEY, title: TITLE, company: COMPANY, address: EARLIER_LINK },
    [["dismissed", DISMISSED_DAYS]],
  );
}

function seedReturned() {
  return seedReadJob({
    key: KEY,
    title: TITLE,
    company: COMPANY,
    address: RETURNED_LINK,
  });
}

function dismissalsOf(postingId: number) {
  return withDatabase((database) =>
    database
      .prepare(
        `SELECT status, never_show_at IS NOT NULL AS is_for_good
           FROM saved_job WHERE posting_id = ?`,
      )
      .all(postingId),
  ).map((row) => ({ ...row }));
}

function neverShow(page: Page) {
  return cardOf(page, TITLE).getByRole("button", { name: "Never show again" });
}

async function readLinkedinAlert(page: Page): Promise<void> {
  seedConnectedGmail();
  copyAlertEmails([LINKEDIN_ALERT]);
  await runWorkerUntilIdle();
  await page.goto("/");
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`a dismissed job posted again, at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`says when it was dismissed, and Never show again keeps it away when it is posted once more${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedDismissed();
      const returned = seedReturned();
      await startSignedIn(page);
      await page.goto("/");

      const day = shortDateText(daysAgo(DISMISSED_DAYS), serverTimeZone());
      await expect(
        cardOf(page, TITLE).getByRole("paragraph").filter({
          hasText: "Posted again",
        }),
      ).toHaveText(
        `Posted again. You dismissed it on ${day}. Never show again`,
      );
      await expectNoSidewaysScroll(page, viewport.width);

      await neverShow(page).click();
      await expect(cardOf(page, TITLE)).toHaveCount(0);
      expect(dismissalsOf(returned.id)).toEqual([
        { status: "dismissed", is_for_good: 1 },
      ]);

      await readLinkedinAlert(page);
      await expect(cardOf(page, OTHER_TITLE_IN_ALERT)).toHaveCount(1);
      await expect(cardOf(page, TITLE)).toHaveCount(0);
    });
  });
}

test.describe("a dismissed job posted again", () => {
  test.use({ viewport: LAPTOP });

  test("comes back from an alert, and once more after a second Dismiss", async ({
    page,
  }) => {
    seedDismissed();
    const returned = seedReturned();
    await startSignedIn(page);
    await page.goto("/");

    await dismissCard(page);
    await expect(cardOf(page, TITLE)).toHaveCount(0);
    expect(dismissalsOf(returned.id)).toEqual([
      { status: "dismissed", is_for_good: 0 },
    ]);

    await readLinkedinAlert(page);
    await expect(cardOf(page, TITLE)).toHaveCount(1);
    await expect(neverShow(page)).toBeVisible();
  });

  test("has no Never show again on a job that was not dismissed before", async ({
    page,
  }) => {
    seedReturned();
    await startSignedIn(page);
    await page.goto("/");

    await expect(cardOf(page, TITLE)).toHaveCount(1);
    await expect(cardOf(page, TITLE).getByText(/Posted again/)).toHaveCount(0);
    await expect(neverShow(page)).toHaveCount(0);
  });

  for (const { last, endedDays, line, linkCount } of [
    {
      last: "the dismissal",
      endedDays: DISMISSED_DAYS + 10,
      line: /^Posted again\. You dismissed it on/,
      linkCount: 1,
    },
    {
      last: "the end of an application",
      endedDays: DISMISSED_DAYS - 10,
      line: /^Posted again\. You applied on .* and got no response\.$/,
      linkCount: 0,
    },
  ]) {
    test(`has one line, for ${last}, when that came last`, async ({ page }) => {
      seedDismissed();
      seedMovedJob(
        { key: KEY, title: TITLE, company: COMPANY, address: APPLIED_LINK },
        [
          ["applied", endedDays + 5],
          ["no_response", endedDays],
        ],
      );
      seedReturned();
      await startSignedIn(page);
      await page.goto("/");

      const lines = cardOf(page, TITLE).getByText(/^Posted again/);
      await expect(lines).toHaveCount(1);
      await expect(lines).toHaveText(line);
      await expect(neverShow(page)).toHaveCount(linkCount);
    });
  }

  test("is left as it is by a press from another site @smoke", async ({
    page,
  }) => {
    seedDismissed();
    const returned = seedReturned();
    await startSignedIn(page);
    await page.goto("/");

    await pressFromOrigin(page, "https://evil.example", () =>
      neverShow(page).click(),
    );

    expect(dismissalsOf(returned.id)).toEqual([]);
  });

  test("is left as it is by a press without a session, which ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    seedDismissed();
    const returned = seedReturned();
    await startSignedIn(page);
    await page.goto("/");
    await expect(neverShow(page)).toBeVisible();
    await forgetSession(page);

    await neverShow(page).click();

    await expectSignInScreen(page);
    expect(dismissalsOf(returned.id)).toEqual([]);
  });
});
