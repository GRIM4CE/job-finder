import { expect, type Page } from "@playwright/test";
import {
  NO_ADDRESS_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import {
  minutesAgo,
  posting,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import {
  clipboardText,
  copyCompany,
  copyTitle,
  titleText,
} from "./clipboard-screen.ts";
import { addSighting, seedFailedRead } from "./failed-reads.ts";
import { countOpenStreams, watchStreams } from "./live-streams.ts";
import {
  addressOf,
  cardNamed,
  detailsCard,
  factValue,
  retryButton,
  seedMovedJob,
  unreadCard,
} from "./job-page-screen.ts";
import {
  pressRead,
  readingButton,
  replaceCard,
  topCard,
} from "./replace-posting.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  dismissCard,
  expectNoSidewaysScroll,
  jobTabs,
  LAPTOP,
  openFirstJob,
  PHONE,
  saveButton,
  saveCard,
  startSignedIn,
  statusSelect,
  runWorkerUntilIdle,
} from "./screen-actions.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
const TITLE = "Platform Engineer";
const COMPANY = "Kestrel Works";
// The fake listing client refuses this address.
const REFUSED_ADDRESS = "https://www.linkedin.com/jobs/view/9000000101/";
// Its page is read, and gives a title and a company of its own.
const READABLE_ADDRESS = "https://www.linkedin.com/jobs/view/9000000001/";
const READABLE_TITLE = "Design Engineer, Design Systems";
// Its page is no job listing, so a read of it ends missing at once.
const NO_LISTING_ADDRESS = "https://jobs.example.com/listing/2";
const NEXT_TRY_MINUTES = 180;
const PAGE_OF_21 = 20;
const CONTROL_HEIGHT = 32;

type UnreadSeed = {
  readonly url?: string | undefined;
  readonly nextTryInMinutes?: number;
  readonly error?: string;
};

// A job from a LinkedIn alert whose page could not be read.
function seedUnread({
  url = REFUSED_ADDRESS,
  nextTryInMinutes,
  error = siteAnsweredMessage(429),
}: UnreadSeed = {}): number {
  const { id } = seedFailedRead(
    posting({
      key: `${COMPANY.toLowerCase()}|unread`,
      title: TITLE,
      company: COMPANY,
      location: "Remote",
      url,
    }),
    { error, nextTryInMinutes },
  );
  addSighting(id, "linkedin_alert");
  return id;
}

// Numbered from the newest, so job 21 opens the second page.
function seedUnreadJobs(count: number): void {
  for (let number = 1; number <= count; number += 1) {
    seedFailedRead(
      posting({
        key: `unread-${String(number)}`,
        title: `Job ${String(number).padStart(2, "0")}`,
        firstSeenAt: minutesAgo(number),
      }),
      { error: siteAnsweredMessage(503) },
    );
  }
}

function backLink(page: Page, view: string) {
  return page.getByRole("link", { name: `Back to ${view}`, exact: true });
}

function replaceLink(page: Page) {
  return unreadCard(page).getByRole("link", { name: "Replace", exact: true });
}

async function openUnreadJob(page: Page, id: number): Promise<void> {
  await startSignedIn(page);
  await page.goto(`/jobs/${String(id)}`);
  await expect(unreadCard(page)).toBeVisible();
}

test.describe("an unread job", () => {
  test.use({ viewport: LAPTOP });

  test("is opened from Unverified, shows why, and after Replace and a better posting is in Search with a score and no longer in Unverified @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    const id = seedUnread();
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);

    await openFirstJob(page);
    await expect(page).toHaveURL(`/jobs/${String(id)}?view=unverified`);
    await expect(unreadCard(page)).toContainText(
      "LinkedIn refused the page. No more tries.",
    );
    await replaceLink(page).click();
    await expect(page).toHaveURL(`/jobs/${String(id)}/replace?view=unverified`);
    await pressRead(page, READABLE_ADDRESS);
    await expect(readingButton(page)).toBeDisabled();

    await runWorkerUntilIdle();

    await expect(page).toHaveURL(`/jobs/${String(id)}?view=unverified`);
    await expect(topCard(page, READABLE_TITLE)).toBeVisible();
    await page.goto("/");
    await expect(badgeOf(cardOf(page, READABLE_TITLE))).toHaveText("88");
    await page.goto(UNVERIFIED_VIEW);
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
  });

  test("keeps the page on Retry, says Trying again soon with no Retry, and when the read fails for good says why with Retry again", async ({
    page,
  }) => {
    const id = seedUnread({
      url: NO_LISTING_ADDRESS,
      error: siteAnsweredMessage(503),
    });
    await openUnreadJob(page, id);
    const card = unreadCard(page);
    await expect(card).toContainText("The site refused the page.");

    await retryButton(card).click();

    await expect(card).toContainText(
      "The site refused the page. Trying again soon.",
    );
    await expect(retryButton(page)).toHaveCount(0);
    await expect(replaceLink(page)).toBeVisible();
    expect(addressOf(page)).toBe(`/jobs/${String(id)}`);

    await runWorkerUntilIdle();
    await page.reload();

    await expect(card).toContainText("The page shows no job. No more tries.");
    await expect(retryButton(card)).toBeVisible();
  });

  test("with an alert that gave no link has no Posting link, no Retry and, from an unknown site, no Found on", async ({
    page,
  }) => {
    const { id } = seedFailedRead(
      { ...posting({ key: "no-link", title: TITLE }), url: undefined },
      { error: NO_ADDRESS_MESSAGE },
    );
    await openUnreadJob(page, id);

    await expect(unreadCard(page)).toContainText(
      "The alert gave no link to the page.",
    );
    await expect(replaceLink(page)).toBeVisible();
    await expect(retryButton(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Posting link" })).toHaveCount(
      0,
    );
    await expect(detailsCard(page).getByRole("term")).toHaveText([
      "Location",
      "Agency",
      "Seen",
    ]);
  });

  test("holds no connection for changes until the job is saved", async ({
    page,
  }) => {
    const id = seedUnread();
    await watchStreams(page);
    await openUnreadJob(page, id);
    // The page's effects have run once its scripts are in.
    await page.waitForLoadState("networkidle");
    expect(await countOpenStreams(page)).toBe(0);

    await saveButton(topCard(page, TITLE)).click();

    await expect(statusSelect(page)).toHaveValue("saved");
    await expect.poll(() => countOpenStreams(page)).toBe(1);
  });

  test("Dismiss returns to the page of Unverified it was opened from, and Save stays on the job's page with Retry and no Replace", async ({
    page,
  }) => {
    seedUnreadJobs(PAGE_OF_21 + 2);
    await startSignedIn(page);
    const secondPage = `${UNVERIFIED_VIEW}&page=2`;
    await page.goto(secondPage);
    await openFirstJob(page);
    const address = addressOf(page);
    expect(address).toMatch(/^\/jobs\/\d+\?view=unverified&page=2$/);
    await expect(backLink(page, "Unverified")).toHaveAttribute(
      "href",
      secondPage,
    );

    await replaceLink(page).click();
    await expect(replaceCard(page)).toBeVisible();
    expect(addressOf(page)).toBe(address.replace("?", "/replace?"));
    await expect(backLink(page, "Unverified")).toHaveAttribute(
      "href",
      secondPage,
    );
    await backLink(page, "Unverified").click();
    await expect(page).toHaveURL(secondPage);

    await openFirstJob(page);
    await topCard(page, "Job 21")
      .getByRole("button", { name: "Dismiss", exact: true })
      .click();
    await expect(page).toHaveURL(secondPage);
    await expect(cards(page).getByRole("heading", { level: 2 })).toHaveText([
      "Job 22",
    ]);

    await openFirstJob(page);
    const openedAddress = addressOf(page);
    await saveButton(topCard(page, "Job 22")).click();

    await expect(statusSelect(page)).toHaveValue("saved");
    expect(addressOf(page)).toBe(openedAddress);
    await expect(backLink(page, "Unverified")).toBeVisible();
    await expect(retryButton(unreadCard(page))).toBeVisible();
    await expect(replaceLink(page)).toHaveCount(0);
    await expect(cardNamed(page, "Summary")).toHaveCount(0);
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the page of an unread job at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("has the reason, the next try, Retry, Replace and the Details rows, and no score, tags, tabs, pay or industry", async ({
      page,
    }) => {
      const id = seedUnread({ nextTryInMinutes: NEXT_TRY_MINUTES });
      seedMovedJob(
        {
          key: `${COMPANY.toLowerCase()}|applied`,
          title: "UI Engineer",
          company: COMPANY,
        },
        [["applied", 6]],
      );
      await openUnreadJob(page, id);

      await expect(backLink(page, "Unverified")).toHaveAttribute(
        "href",
        UNVERIFIED_VIEW,
      );
      const header = topCard(page, TITLE);
      await expect(header).toContainText(COMPANY);
      await expect(
        header.getByRole("link", { name: "Posting link" }),
      ).toHaveAttribute("href", REFUSED_ADDRESS);
      // The two with no text are the copy buttons.
      await expect(header.getByRole("button")).toHaveText([
        "",
        "",
        "Dismiss",
        "Save",
      ]);
      await expect(header.getByRole("list")).toHaveCount(0);
      await expect(header.getByText("Waiting")).toHaveCount(0);
      await expect(jobTabs(page)).toHaveCount(0);

      const card = unreadCard(page);
      await expect(card.getByRole("heading")).toHaveText(
        "Could not read the posting",
      );
      await expect(card.getByRole("paragraph")).toHaveText(
        "LinkedIn refused the page. Next try in about 3 hours.",
      );
      await expect(card.getByRole("button")).toHaveText(["Retry"]);
      await expect(card.getByRole("link")).toHaveText(["Replace"]);
      await expect(replaceLink(page)).toHaveAttribute(
        "href",
        `/jobs/${String(id)}/replace`,
      );

      await expect(detailsCard(page).getByRole("term")).toHaveText([
        "Location",
        "Agency",
        "Seen",
        "Found on",
      ]);
      await expect(factValue(page, "Location")).toHaveText("Remote");
      await expect(factValue(page, "Seen")).toHaveText(
        /^(just now|\d+ min ago)$/,
      );
      await expect(factValue(page, "Found on")).toHaveText("LinkedIn");
      await expect(detailsCard(page).getByRole("link")).toHaveCount(0);
      await expect(cardNamed(page, "Summary")).toHaveCount(0);
      await expect(cardNamed(page, "Score")).toHaveCount(0);
      await expect(cardNamed(page, "What they ask for")).toHaveCount(0);

      const retry = await boxOf(retryButton(card));
      const replace = await boxOf(replaceLink(page));
      expect(retry.height).toBe(CONTROL_HEIGHT);
      expect(replace.height).toBe(CONTROL_HEIGHT);
      expect(replace.y).toBe(retry.y);
      expect(replace.x).toBeGreaterThan(retry.x + retry.width);

      const applied = cardNamed(page, "You applied here");
      await expect(applied.getByRole("link")).toHaveText(["UI Engineer"]);
      const top = await boxOf(header);
      const unread = await boxOf(card);
      const details = await boxOf(detailsCard(page));
      const applications = await boxOf(applied);
      expect(details.y).toBeGreaterThanOrEqual(top.y + top.height);
      expect(applications.y).toBeGreaterThanOrEqual(details.y + details.height);
      if (viewport.width === PHONE.width) {
        expect(unread.y).toBeGreaterThanOrEqual(details.y + details.height);
        expect(applications.y).toBeGreaterThanOrEqual(unread.y + unread.height);
      } else {
        expect(unread.y).toBe(details.y);
        expect(details.x).toBeGreaterThanOrEqual(unread.x + unread.width);
        expect(applications.x).toBe(details.x);
      }
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });

  test.describe(`an Unverified card at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport, permissions: ["clipboard-read", "clipboard-write"] });

    test("has no Retry and no Fix it, works its own controls without opening the page, and opens it from anywhere else with the list's page and sort", async ({
      page,
    }) => {
      seedUnreadJobs(PAGE_OF_21 + 3);
      await startSignedIn(page);
      const address = `${UNVERIFIED_VIEW}&page=2&sort=score`;
      await page.goto(address);
      const card = cardOf(page, "Job 21");

      await expect(card.getByRole("button")).toHaveText([
        "",
        "",
        "Dismiss",
        "Save",
      ]);
      await expect(card.getByRole("link")).toHaveText([
        "Job 21",
        "Posting link",
      ]);
      await expect(page.getByRole("link", { name: /fix/i })).toHaveCount(0);

      const popup = page.waitForEvent("popup");
      await card.getByRole("link", { name: "Posting link" }).click();
      await (await popup).close();
      await titleText(card, "Job 21").hover();
      await copyTitle(card).click();
      await expect.poll(() => clipboardText(page)).toBe("Job 21");
      await card.getByText("Northwind Labs").hover();
      await copyCompany(card).click();
      await expect.poll(() => clipboardText(page)).toBe("Northwind Labs");
      expect(addressOf(page)).toBe(address);

      await saveCard(page);
      await dismissCard(page);
      await expect(cards(page)).toHaveCount(1);
      expect(addressOf(page)).toBe(address);

      await cardOf(page, "Job 23")
        .getByText("The site refused the page. No more tries.")
        .click({ force: true });
      await expect(page).toHaveURL(
        /\/jobs\/\d+\?view=unverified&page=2&sort=score$/,
      );
      await expect(topCard(page, "Job 23")).toBeVisible();
    });
  });
}
