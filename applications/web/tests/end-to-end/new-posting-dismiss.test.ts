import { type ViewCounts } from "@job-finder/database/saved-job-queries";
import { type Locator, type Page, expect } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedScore, seedScoreTask } from "./read-job-state.ts";
import { countJobs } from "./job-counts.ts";
import { unreadCard } from "./job-page-screen.ts";
import { addLinkButton } from "./replace-posting.ts";
import { cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  dismissCard,
  expectTitles,
  forgetSession,
  expectSignInScreen,
  LAPTOP,
  openFirstJob,
  PHONE,
  pressFromOrigin,
  saveButton,
  startWithThreePostings,
  expectSectionEntry,
  startSignedIn,
  expectShownList,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

// Copy title and Copy company name are icon buttons with no text; they come
// first on a card.
const COPY_BUTTON_TEXTS = ["", ""];

const ZERO_COUNTS: ViewCounts = {
  new: 0,
  unverified: 0,
  saved: 0,
  reviewing: 0,
  applied: 0,
  interviewing: 0,
  offer: 0,
  closed: 0,
  low: 0,
};
const RIGHT_EDGE_TOLERANCE = 2;

test.use({ viewport: LAPTOP });

function dismissButton(card: Locator): Locator {
  return card.getByRole("button", { name: "Dismiss", exact: true });
}

async function expectDismissLeftOfSave(
  page: Page,
  titles: readonly string[],
): Promise<void> {
  for (const title of titles) {
    const card = cardOf(page, title);
    const dismiss = await boxOf(dismissButton(card));
    const save = await boxOf(saveButton(card));
    expect(dismiss.x + dismiss.width, title).toBeLessThan(save.x);
    expect(save.x - (dismiss.x + dismiss.width), title).toBeCloseTo(8, 0);
    expect(Math.abs(dismiss.y - save.y), title).toBeLessThan(1);
  }
}

function savedJobRows() {
  return withDatabase((database) => ({
    jobs: database
      .prepare(
        "SELECT status, origin, closed_from, saved_at, updated_at FROM saved_job",
      )
      .all() as {
      status: string;
      origin: string;
      closed_from: string | null;
      saved_at: string;
      updated_at: string;
    }[],
    events: database
      .prepare("SELECT from_status, to_status, at FROM status_event")
      .all(),
  }));
}

test.describe("Dismiss on a card in Search", () => {
  test("on the second of three leaves the other two in order, counts Search 2, and stays gone after a reload @smoke", async ({
    page,
  }) => {
    await startWithThreePostings(page);
    await page.goto("/");

    await dismissCard(page, 1);

    await expectTitles(page, ["Newest", "Oldest"]);
    await expectShownList(page, "Matches 2");
    await expectSectionEntry(page, "Search 2");
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
    await page.reload();
    await expectTitles(page, ["Newest", "Oldest"]);
    await expectShownList(page, "Matches 2");
  });
});

test.describe("the cards in Search, at the laptop width", () => {
  test("a scored, a waiting and a not scored card in Search and an unverified card each have Dismiss left of Save", async ({
    page,
  }) => {
    const [scored, waiting] = seedPostings([
      posting({ key: "scored", title: "Scored One", location: "Remote" }),
      posting({
        key: "waiting",
        title: "Waiting One",
        location: "Remote",
        firstSeenAt: minutesAgo(10),
      }),
    ]);
    seedPostings([
      posting({
        key: "plain",
        title: "Plain One",
        location: "Remote",
        firstSeenAt: minutesAgo(20),
      }),
    ]);
    seedPostings(
      [
        posting({
          key: "missing",
          title: "Missing One",
          location: "Remote",
          firstSeenAt: minutesAgo(30),
        }),
      ],
      "missing",
    );
    seedProfileVersion();
    seedScore(scored.id, 88);
    seedScoreTask(waiting.id, "queued");
    await startSignedIn(page);
    await page.goto("/");

    await expectDismissLeftOfSave(page, [
      "Scored One",
      "Waiting One",
      "Plain One",
    ]);
    await expect(cardOf(page, "Waiting One")).toContainText("Waiting");
    await page.goto("/?view=unverified");
    await expectDismissLeftOfSave(page, ["Missing One"]);
  });
});

for (const [name, viewport] of [
  ["phone", PHONE],
  ["laptop", LAPTOP],
] as const) {
  test.describe(`the cards in Search, at the ${name} width`, () => {
    test.use({ viewport });

    test("on an unverified card with no more tries, the line ends in Add link and the card has only Dismiss and Save, and the job's page has no Retry and Add link in the line", async ({
      page,
    }) => {
      seedPostings(
        [posting({ key: "missing", title: "Missing One", location: "Remote" })],
        "missing",
      );
      await startSignedIn(page);
      await page.goto("/?view=unverified");
      const card = cardOf(page, "Missing One");
      const line = card
        .locator("p")
        .filter({ hasText: "The page could not be read." });

      await expect(line).toHaveText(
        "The page could not be read. No more tries. Add link",
      );
      await expect(line.getByRole("button")).toHaveText(["Add link"]);
      await expect(line).toHaveCSS("font-size", "13px");
      await expect(card.getByRole("button")).toHaveText([
        ...COPY_BUTTON_TEXTS,
        "Add link",
        "Dismiss",
        "Save",
      ]);

      await openFirstJob(page);
      const unread = unreadCard(page);
      await expect(unread.getByRole("button")).toHaveText(["Add link"]);
      await expect(unread.getByRole("link")).toHaveText([
        "Search the web for this job",
      ]);
      const textBox = await boxOf(unread.getByRole("paragraph").first());
      const add = await boxOf(addLinkButton(unread));
      expect(add.x).toBeGreaterThanOrEqual(textBox.x);
      expect(add.x + add.width).toBeLessThanOrEqual(textBox.x + textBox.width);
      expect(add.y).toBeGreaterThanOrEqual(textBox.y);
      expect(add.y + add.height).toBeLessThanOrEqual(
        textBox.y + textBox.height,
      );
    });

    test("on a card that is not scored, Score is in the corner above the company line, level with Save's right edge, and pressing it shows Waiting in its place", async ({
      page,
    }) => {
      seedPostings([
        posting({ key: "plain", title: "Plain One", location: "Remote" }),
      ]);
      seedProfileVersion();
      await startSignedIn(page);
      await page.goto("/");
      const card = cardOf(page, "Plain One");
      const score = card.getByRole("button", { name: "Score", exact: true });

      const scoreBox = await boxOf(score);
      const save = await boxOf(saveButton(card));
      const company = await boxOf(card.getByText("Northwind Labs"));
      expect(
        Math.abs(scoreBox.x + scoreBox.width - (save.x + save.width)),
      ).toBeLessThanOrEqual(RIGHT_EDGE_TOLERANCE);
      expect(scoreBox.y + scoreBox.height).toBeLessThanOrEqual(company.y);
      await expect(card.getByText("Not scored.")).toBeVisible();
      await expect(card.getByRole("button")).toHaveText([
        ...COPY_BUTTON_TEXTS,
        "Score",
        "Dismiss",
        "Save",
      ]);

      await score.click();

      const waiting = card.getByText("Waiting", { exact: true });
      await expect(waiting).toBeVisible();
      await expect(score).toHaveCount(0);
      await expect(card.getByText("Not scored.")).toHaveCount(0);
      const waitingBox = await boxOf(waiting);
      expect(waitingBox.x + waitingBox.width).toBeCloseTo(
        scoreBox.x + scoreBox.width,
        0,
      );
    });
  });
}

test.describe("the dismiss action", () => {
  test.beforeEach(async ({ page }) => {
    await startWithThreePostings(page);
    await page.goto("/");
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`dismisses nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, () =>
        dismissButton(cards(page).first()).click(),
      );

      expect(answered).toBe(status);
      await page.goto("/");
      await expectShownList(page, "Matches 3");
      expect(countJobs()).toEqual({ ...ZERO_COUNTS, new: 3 });
      expect(savedJobRows()).toEqual({ jobs: [], events: [] });
    });
  }

  test("without a session dismisses nothing and ends on the sign-in screen @smoke", async ({
    page,
  }: {
    page: Page;
  }) => {
    const dismiss = dismissButton(cards(page).first());
    await expect(dismiss).toBeVisible();
    await forgetSession(page);

    await dismiss.click();

    await expectSignInScreen(page);
    expect(savedJobRows()).toEqual({ jobs: [], events: [] });
  });
});
