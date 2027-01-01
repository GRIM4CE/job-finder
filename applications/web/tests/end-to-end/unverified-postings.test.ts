import {
  OVER_BUDGET_SKIP_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { type Page, expect } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostingToRead,
  test,
} from "./database-state.ts";
import { makeReadTaskDue, seedFailedRead } from "./failed-reads.ts";
import { retryButton, unreadCard } from "./job-page-screen.ts";
import { cardOf, RED } from "./score-screen.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  boxOf,
  cards,
  openFirstJob,
  sidebar,
  startSignedIn,
  expectListOption,
  expectShownList,
} from "./screen-actions.ts";
import { runWorkerOnce } from "./test-server.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
// The fake listing client refuses this address.
const REFUSED_ADDRESS = "https://www.linkedin.com/jobs/view/9000000101/";
const REFUSED_LINE = "LinkedIn refused the page.";
const ONE_MORE_LINE = `${REFUSED_LINE} One more try in about an hour.`;
const TWICE_LINE = "LinkedIn refused the page twice. No more tries.";
const MINUTES_PER_HOUR = 60;
const LONG_TITLE =
  "Principal Staff Senior Lead Distributed Systems Reliability Engineering Manager For The Platform";
const RIGHT_EDGE_TOLERANCE = 2;

async function expectSidebarLinks(
  page: Page,
  names: readonly string[],
): Promise<void> {
  await expect(sidebar(page).getByRole("link")).toHaveText([...names]);
}

test.describe("a job whose page the site refuses", () => {
  test.beforeEach(async ({ page }) => {
    seedPostingToRead(
      posting({
        key: "refused",
        title: "Platform Engineer",
        company: "Kestrel Works",
        location: "Remote",
        url: REFUSED_ADDRESS,
      }),
    );
    await startSignedIn(page);
    // The mail check is due first and goes ahead of the read.
    const mailCheck = await runWorkerOnce();
    expect(mailCheck.status, mailCheck.output).toBe(0);
    const read = await runWorkerOnce();
    expect(read.status, read.output).toBe(0);
  });

  test("shows in Unverified after the first try with one more to come and after the second with none, with no Retry, and not in Search @smoke", async ({
    page,
  }) => {
    await page.goto(UNVERIFIED_VIEW);

    const card = cardOf(page, "Platform Engineer");
    await expect(card).toContainText(ONE_MORE_LINE);
    await expect(retryButton(card)).toHaveCount(0);
    await expectShownList(page, "Unverified 1");
    await expectListOption(page, "Matches 0");
    await expectSidebarLinks(page, ["Search 0", ...PAGE_LINKS]);
    await page.goto("/");
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByText("No new jobs")).toBeVisible();

    await page.goto(UNVERIFIED_VIEW);
    await openFirstJob(page);
    const unread = unreadCard(page);
    await expect(unread.getByRole("heading")).toHaveText("Not read yet");
    await expect(unread).toContainText(ONE_MORE_LINE);
    await expect(retryButton(unread)).toHaveCount(0);

    makeReadTaskDue();
    const secondRead = await runWorkerOnce();
    expect(secondRead.status, secondRead.output).toBe(0);

    await page.goto(UNVERIFIED_VIEW);
    await expect(card).toContainText(TWICE_LINE);
    await openFirstJob(page);
    await expect(unread.getByRole("heading")).toHaveText("Could not be read");
    await expect(unread).toContainText(TWICE_LINE);
    await expect(retryButton(unread)).toHaveCount(0);
  });
});

test.describe("Dismiss and Save on an unverified card", () => {
  test("each take it out of the view and lower its count, and Save raises Saved @smoke", async ({
    page,
  }) => {
    seedFailedRead(
      posting({
        key: "newer",
        title: "Newer One",
        firstSeenAt: minutesAgo(10),
      }),
      { error: siteAnsweredMessage(503), nextTryInMinutes: MINUTES_PER_HOUR },
    );
    seedFailedRead(
      posting({
        key: "older",
        title: "Older One",
        firstSeenAt: minutesAgo(20),
      }),
      { error: OVER_BUDGET_SKIP_MESSAGE },
    );
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    await expectShownList(page, "Unverified 2");

    await cardOf(page, "Newer One")
      .getByRole("button", { name: "Dismiss", exact: true })
      .click();

    await expect(cardOf(page, "Newer One")).toHaveCount(0);
    await expectShownList(page, "Unverified 1");
    await expectSidebarLinks(page, ["Search 0", ...PAGE_LINKS]);

    await cardOf(page, "Older One")
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expectShownList(page, "Unverified 0");
    await expectSidebarLinks(page, ["Search 0", "Saved 1", ...PAGE_LINKS]);
  });
});

test.describe("the Unverified view", () => {
  test.beforeEach(async ({ page }) => {
    seedFailedRead(
      posting({
        key: "later",
        title: LONG_TITLE,
        location: "Remote",
        firstSeenAt: minutesAgo(10),
      }),
      {
        error: siteAnsweredMessage(503),
        nextTryInMinutes: 3 * MINUTES_PER_HOUR,
      },
    );
    seedFailedRead(
      posting({
        key: "none",
        title: "No More Tries",
        location: "Remote",
        firstSeenAt: minutesAgo(20),
      }),
      { error: siteAnsweredMessage(503) },
    );
    seedFailedRead(
      posting({
        key: "budget",
        title: "Over Budget",
        location: "Remote",
        firstSeenAt: minutesAgo(30),
      }),
      { error: OVER_BUDGET_SKIP_MESSAGE },
    );
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
  });

  test("has a card with a later try, one with no more tries and one over budget, each with its line and Add link, no Retry and Dismiss left of Save, and Retry on the page of the one over budget alone", async ({
    page,
  }) => {
    const lines = [
      [LONG_TITLE, "The site refused the page. One more try in about 3 hours."],
      ["No More Tries", "The site refused the page twice. No more tries."],
      ["Over Budget", OVER_BUDGET_SKIP_MESSAGE],
    ] as const;
    // The heading of each one's page, and how many Retry buttons it has.
    const pages = {
      [LONG_TITLE]: ["Not read yet", 0],
      "No More Tries": ["Could not be read", 0],
      "Over Budget": ["Could not be read", 1],
    } as const;
    await expectShownList(page, "Unverified 3");
    for (const [title, text] of lines) {
      const card = cardOf(page, title);
      await expect(card.getByText(/^Seen \d+ min ago$/)).toBeVisible();
      const line = card.locator("p").filter({ hasText: text });
      await expect(line).toHaveText(`${text} Add link`);
      await expect(line).toHaveCSS("font-size", "13px");
      await expect(line).toHaveCSS("color", RED);
      await expect(retryButton(card)).toHaveCount(0);
      const dismiss = await boxOf(
        card.getByRole("button", { name: "Dismiss", exact: true }),
      );
      const save = await boxOf(
        card.getByRole("button", { name: "Save", exact: true }),
      );
      expect(dismiss.x + dismiss.width, title).toBeLessThan(save.x);
      await expect(card.getByText("Details missing")).toHaveCount(0);
      await expect(card.getByRole("button", { name: "Score" })).toHaveCount(0);
    }
    for (const [title, text] of lines) {
      await page.goto(UNVERIFIED_VIEW);
      await cardOf(page, title)
        .getByRole("heading", { level: 2 })
        .getByText(title, { exact: true })
        .click();
      const unread = unreadCard(page);
      await expect(unread.getByRole("paragraph")).toHaveText([
        `${text} Add link`,
        "Search the web for this job",
      ]);
      const why = unread.getByRole("paragraph").first();
      await expect(why).toHaveCSS("color", RED);
      await expect(why).toHaveCSS("font-size", "16px");
      await expect(why).toHaveCSS("font-weight", "400");
      const [heading, retries] = pages[title];
      await expect(unread.getByRole("heading")).toHaveText(heading);
      await expect(retryButton(unread)).toHaveCount(retries);
    }
    // The last page opened is the one with Retry, under the search link.
    const unread = unreadCard(page);
    const textBox = await boxOf(unread.getByRole("paragraph").last());
    const retry = await boxOf(retryButton(unread));
    expect(retry.y).toBeGreaterThanOrEqual(textBox.y + textBox.height);
  });

  test("has the posting link and time under the top right, level with the company line, and the buttons at the bottom right, flush with each other", async ({
    page,
  }) => {
    const card = cardOf(page, "No More Tries");
    const link = await boxOf(card.getByRole("link", { name: "Posting link" }));
    const save = await boxOf(
      card.getByRole("button", { name: "Save", exact: true }),
    );
    const company = await boxOf(card.getByText("Northwind Labs, Remote"));

    expect(
      Math.abs(link.x + link.width - (save.x + save.width)),
    ).toBeLessThanOrEqual(RIGHT_EDGE_TOLERANCE);
    expect(link.y).toBeLessThan(save.y);
    expect(Math.abs(link.y - company.y)).toBeLessThanOrEqual(2);
    await expectShownList(page, "Unverified 3");
  });
});
