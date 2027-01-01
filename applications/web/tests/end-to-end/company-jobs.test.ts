import { expect, type Locator, type Page } from "@playwright/test";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { posting, test, withDatabase } from "./database-state.ts";
import { seedFailedRead } from "./failed-reads.ts";
import { cardNamed, daysAgo, openJob, unreadCard } from "./job-page-screen.ts";
import { seedReadJob } from "./read-job-state.ts";
import { badgeOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
const COMPANY = "Otterburn Labs";
const LONE_COMPANY = "Thistledown Apps";
const TITLE = "Web Engineer";
const SAVED_TITLE = "Senior Frontend Engineer";
const DISMISSED_TITLE = "Product Engineer";
const LOCATION = "Remote, United States";
const RED_LINE = "LinkedIn refused the page twice. No more tries.";
const SCORES_LINE = "Other jobs here scored 88 and 64.";
const SEARCH_LINK = "Search the web for this job";
const SEARCH_ADDRESS =
  "https://www.google.com/search?q=%22Web%20Engineer%22%20%22Otterburn%20Labs%22";
// Between the unread card and the card under it, as in the side column.
const CARD_GAP = 8;
const LINE_GAP = 2;
const LEAST_GAP_ACROSS_A_ROW = 16;

function seedUnread(company: string): number {
  return seedFailedRead(
    posting({
      key: canonicalKey(company, TITLE),
      title: TITLE,
      company,
      location: LOCATION,
      url: `https://www.linkedin.com/jobs/view/${String(company.length)}/`,
    }),
    { error: siteAnsweredMessage(429) },
  ).id;
}

function seedScoredJob(title: string, worthApplying: number, age: number) {
  return seedReadJob({
    key: canonicalKey(COMPANY, title),
    title,
    company: COMPANY,
    location: LOCATION,
    worthApplying,
    firstSeenAt: daysAgo(age),
  }).id;
}

// A saved job scored 88 and, first seen before it, a dismissed one scored 64.
function seedSavedAndDismissed(): number {
  const saved = seedScoredJob(SAVED_TITLE, 88, 23);
  const dismissed = seedScoredJob(DISMISSED_TITLE, 64, 62);
  withDatabase((database) => {
    insertSavedJob(database, saved, daysAgo(22));
    insertDismissedJob(database, dismissed, daysAgo(61));
  });
  return saved;
}

function searchLink(page: Page): Locator {
  return unreadCard(page).getByRole("link", { name: SEARCH_LINK, exact: true });
}

function companyCard(page: Page, company = COMPANY): Locator {
  return cardNamed(page, `Other jobs from ${company}`);
}

// A row's title and location are at the left, its state words and score at the
// right, inside the card.
async function expectRow(
  row: Locator,
  card: Locator,
  expected: { title: string; state: string; score: string },
): Promise<void> {
  await expect(row.locator("p")).toHaveText([expected.title, LOCATION]);
  await expect(badgeOf(row)).toHaveText(expected.score);
  const words = row.getByText(expected.state, { exact: true });
  await expect(words).toBeVisible();

  const title = await boxOf(row.locator("p").first());
  const state = await boxOf(words);
  const badge = await boxOf(badgeOf(row));
  const outer = await boxOf(card);
  expect(state.x - (title.x + title.width)).toBeGreaterThanOrEqual(
    LEAST_GAP_ACROSS_A_ROW,
  );
  expect(badge.x).toBeGreaterThan(state.x + state.width);
  expect(badge.x + badge.width).toBeLessThanOrEqual(outer.x + outer.width);
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`other jobs at an unread job's company, at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`its Unverified card says how they scored, in a card as high as one with no such words, and a press on them opens its page${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      const id = seedUnread(COMPANY);
      seedUnread(LONE_COMPANY);
      seedSavedAndDismissed();
      await startSignedIn(page);
      await page.goto(UNVERIFIED_VIEW);
      const card = cards(page).filter({ hasText: COMPANY });
      const lone = cards(page).filter({ hasText: LONE_COMPANY });

      const words = card.getByText(SCORES_LINE, { exact: true });
      await expect(words).toBeVisible();
      await expect(lone).toContainText(RED_LINE);
      await expect(lone.getByText(/scored/)).toHaveCount(0);
      const red = await boxOf(card.locator("p").filter({ hasText: RED_LINE }));
      const gray = await boxOf(words);
      expect(gray.y - (red.y + red.height)).toBeCloseTo(LINE_GAP, 0);
      expect((await boxOf(card)).height).toBeCloseTo(
        (await boxOf(lone)).height,
        0,
      );
      await expectNoSidewaysScroll(page, viewport.width);

      await words.click({ position: { x: 8, y: gray.height / 2 } });

      await expect(page).toHaveURL(`/jobs/${String(id)}?view=unverified`);
      await expect(unreadCard(page)).toBeVisible();
    });

    test("its page has the search link and, under the unread card, a row for each with its state and score, and a job with none has no such card", async ({
      page,
    }) => {
      const id = seedUnread(COMPANY);
      const loneId = seedUnread(LONE_COMPANY);
      const savedId = seedSavedAndDismissed();
      await openJob(page, id);

      await expect(searchLink(page)).toHaveAttribute("target", "_blank");
      await expect(searchLink(page)).toHaveAttribute(
        "rel",
        "noopener noreferrer",
      );
      await expect(searchLink(page)).toHaveAttribute("href", SEARCH_ADDRESS);
      const card = companyCard(page);
      const unread = await boxOf(unreadCard(page));
      const outer = await boxOf(card);
      expect(outer.x).toBe(unread.x);
      expect(outer.y - (unread.y + unread.height)).toBeCloseTo(CARD_GAP, 0);

      const rows = card.getByRole("listitem");
      await expect(rows).toHaveCount(2);
      const saved = rows.nth(0);
      const dismissed = rows.nth(1);
      await expectRow(saved, card, {
        title: SAVED_TITLE,
        state: "Saved 3 weeks ago",
        score: "88",
      });
      await expectRow(dismissed, card, {
        title: DISMISSED_TITLE,
        state: "Dismissed 2 months ago",
        score: "64",
      });
      await expect(dismissed.getByRole("link")).toHaveCount(0);
      await expectNoSidewaysScroll(page, viewport.width);
      await badgeOf(saved).click();
      await expect(saved.getByText("Can do")).toBeVisible();

      await saved.getByRole("link", { name: SAVED_TITLE, exact: true }).click();
      await expect(page).toHaveURL(`/jobs/${String(savedId)}`);

      await page.goto(`/jobs/${String(loneId)}`);
      await expect(searchLink(page)).toBeVisible();
      await expect(page.getByText(/Other jobs from/)).toHaveCount(0);
    });
  });
}

test.describe("the page of a saved unread job", () => {
  test.use({ viewport: LAPTOP });

  test("has the search link and the card, where a job with no location has its title alone, and only a job with a page is a link", async ({
    page,
  }) => {
    const id = seedUnread(COMPANY);
    const open = seedScoredJob(SAVED_TITLE, 72, 1);
    const filtered = seedScoredJob(DISMISSED_TITLE, 58, 2);
    withDatabase((database) => {
      insertSavedJob(database, id, daysAgo(0));
      database
        .prepare("UPDATE posting SET location = NULL WHERE id = ?")
        .run(open);
      insertFilterVerdict(database, {
        postingId: filtered,
        profileVersionId: undefined,
        rule: "location",
        outcome: "filtered",
        reason: "Seeded as filtered out.",
        createdAt: daysAgo(0),
      });
    });
    await openJob(page, id);

    await expect(unreadCard(page).getByRole("link")).toHaveText([SEARCH_LINK]);
    const card = companyCard(page);
    const rows = card.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    const alone = rows.nth(0);
    await expect(alone.locator("p")).toHaveText([SAVED_TITLE]);
    await expect(
      alone.getByRole("link", { name: SAVED_TITLE, exact: true }),
    ).toHaveAttribute("href", `/jobs/${String(open)}`);
    const heading = await boxOf(card.getByRole("heading"));
    expect((await boxOf(alone.locator("p"))).x).toBe(heading.x);
    await expect(alone.getByText("Seen yesterday")).toBeVisible();
    await expect(rows.nth(1).locator("p").first()).toHaveText(DISMISSED_TITLE);
    await expect(rows.nth(1).getByRole("link")).toHaveCount(0);
  });
});
