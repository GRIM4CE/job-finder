import { type Locator, type Page, expect } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostings,
  test,
  withDatabase,
} from "./database-state.ts";
import { retryButton, unreadCard } from "./job-page-screen.ts";
import {
  cards,
  connectGmail,
  LAPTOP,
  openFirstJob,
  pressFromOrigin,
  runWorker,
  runWorkerUntilIdle,
  expectSectionEntry,
  startSignedIn,
  expectListOption,
  expectShownList,
} from "./screen-actions.ts";
import { copyAlertEmails, OUTSIDE_REQUESTS } from "./test-server.ts";

const BUILT_IN_ALERT = "built-in-job-alert.eml";
const LINKEDIN_ALERT = "linkedin-job-alert.eml";
// The fake listing client answers this with a page its Built In reader reads.
const READABLE_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
const MISSING_TEXT = "The page could not be read.";
const UNVERIFIED_VIEW = "/?view=unverified";

function missingCard(page: Page) {
  return cards(page).filter({ hasText: MISSING_TEXT });
}

async function startWithMissingCard(page: Page): Promise<void> {
  seedPostings(
    [
      posting({
        key: "missing",
        title: "Platform Engineer",
        company: "Kestrel Works",
        location: "Remote",
        url: READABLE_ADDRESS,
      }),
    ],
    "missing",
  );
  await startSignedIn(page);
  await page.goto(UNVERIFIED_VIEW);
}

async function linkAndSaveRightEdges(card: Locator): Promise<number[]> {
  const link = await card
    .getByRole("link", { name: "Posting link" })
    .boundingBox();
  const save = await card
    .getByRole("button", { name: "Save", exact: true })
    .boundingBox();
  expect(link).not.toBeNull();
  expect(save).not.toBeNull();
  return [link!.x + link!.width, save!.x + save!.width];
}

function readAttempts(): number {
  return withDatabase(
    (database) =>
      database.prepare("SELECT attempts FROM listing").get() as {
        attempts: number;
      },
  ).attempts;
}

test.describe("a posting shows only after its listing is read", () => {
  test("after the worker reads a Built In alert and a LinkedIn alert and their listings, the alerts' postings are in Search and none is in Unverified @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await connectGmail(page);
    copyAlertEmails([BUILT_IN_ALERT, LINKEDIN_ALERT]);

    await runWorker();

    await page.goto("/");
    await expect(page.getByText("No new jobs")).toBeVisible();

    await runWorkerUntilIdle();

    await page.goto("/");
    await expectShownList(page, "Matches 8");
    await expect(cards(page)).toHaveCount(8);
    await expectSectionEntry(page, "Search 8");
    await expectListOption(page, "Unverified 0");
    const readers = withDatabase(
      (database) =>
        database
          .prepare(
            "SELECT DISTINCT reader, read_status FROM listing ORDER BY reader",
          )
          .all() as { reader: string; read_status: string }[],
    );
    expect(readers).toEqual([
      { reader: "built_in", read_status: "read" },
      { reader: "linkedin", read_status: "read" },
    ]);
  });
});

test.describe("an unverified posting that has no more tries, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("keeps the posting link flush with Save's right edge on a laptop, in a card in Search and in one in Unverified", async ({
    page,
  }) => {
    seedPostings([
      posting({
        key: "ordinary",
        title: "Ordinary",
        firstSeenAt: minutesAgo(5),
      }),
    ]);
    await startWithMissingCard(page);

    const unverified = await linkAndSaveRightEdges(cards(page).first());
    await page.goto("/");
    const ordinary = await linkAndSaveRightEdges(cards(page).first());

    expect(unverified[0]).toBeCloseTo(unverified[1], 0);
    expect(ordinary[0]).toBeCloseTo(ordinary[1], 0);
  });
});

// Retry is on the job's page, which the card opens.
async function startOnMissingJob(page: Page): Promise<void> {
  await startWithMissingCard(page);
  await openFirstJob(page);
}

test.describe("Retry", () => {
  test("leaves the page in place with Trying again soon and no Retry, and after the worker reads its page the card is in Search @smoke", async ({
    page,
  }) => {
    await startOnMissingJob(page);
    const address = page.url();

    await retryButton(unreadCard(page)).click();

    const tryingText = `${MISSING_TEXT} Trying again soon.`;
    await expect(unreadCard(page)).toContainText(tryingText);
    await expect(retryButton(page)).toHaveCount(0);
    await expect(page).toHaveURL(address);
    await page.goto(UNVERIFIED_VIEW);
    const card = cards(page).filter({ hasText: "Platform Engineer" });
    await expect(card).toContainText(tryingText);
    await expect(cards(page)).toHaveCount(1);
    await runWorkerUntilIdle();
    await page.goto(UNVERIFIED_VIEW);
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await page.goto("/");
    await expectShownList(page, "Matches 1");
    await expect(
      cards(page).getByRole("heading", { name: "Platform Engineer" }),
    ).toBeVisible();
    expect(readAttempts()).toBe(1);
  });

  // Next refuses another site's Origin itself. With no Origin, only the app's
  // guard stands.
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      await startOnMissingJob(page);

      const answered = await pressFromOrigin(page, origin, () =>
        retryButton(unreadCard(page)).click(),
      );

      expect(answered).toBe(status);
      await page.goto(UNVERIFIED_VIEW);
      await expect(missingCard(page)).toHaveCount(1);
      const queued = withDatabase(
        (database) =>
          database.prepare("SELECT count(*) AS c FROM task").get() as {
            c: number;
          },
      ).c;
      expect(queued).toBe(0);
    });
  }
});
