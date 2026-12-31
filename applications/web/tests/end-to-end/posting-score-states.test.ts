import { expect } from "@playwright/test";
import { queueDeepReadForPassedPosting } from "@job-finder/database/deep-read-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import { summaryCard } from "./job-page-screen.ts";
import {
  listProfileVersions,
  posting,
  seedModelSpend,
  seedPostings,
  seedPostingToRead,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import {
  scoreTaskPayloads,
  scoringCallCacheTokens,
  seedReadJob,
  seedScoreTask,
} from "./read-job-state.ts";
import { badgeOf, cardOf, GREEN, scoreButton, tagsOf } from "./score-screen.ts";
import {
  cards,
  expectNoSidewaysScroll,
  field,
  LAPTOP,
  pressFromOrigin,
  runWorker,
  runWorkerUntilIdle,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS, TEST_DAILY_CAP_DOLLARS } from "./test-server.ts";

// The fake listing client answers this with a page its Built In reader reads.
const READABLE_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
const FAKE_SUMMARY =
  "Own the editor and sharing features end to end in a small product team.";
const FAKE_TAGS = ["TypeScript", "React", "Node", "Postgres"];
const SKIPPED_TEXT = "Skipped: over the model budget.";
const MICRODOLLARS_PER_DOLLAR = 1_000_000;
const SCORED_CALLS = 3;

test.describe("the worker scores a posting", () => {
  test.use({ viewport: LAPTOP });

  test("after the worker reads, filters and scores it with the fake clients, its card shows 88, the fake summary and the four technologies of its read @smoke", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: undefined });
    const { id } = seedPostingToRead(
      posting({
        key: "read-me",
        title: "Product Engineer",
        company: "Harbor & Finch",
        location: "Remote",
        url: READABLE_ADDRESS,
      }),
    );
    await startSignedIn(page);
    // Four ticks: the mail check, the sorting a new profile queues, the listing
    // read and the filter.
    await runWorker();
    await runWorker();
    await runWorker();
    await runWorker();
    // The fixture page names no technology, so the posting is given its read
    // before the worker would make one.
    seedTechnologyRead(id, FAKE_TAGS);

    await runWorkerUntilIdle();

    await page.goto("/");
    const card = cards(page).first();
    const badge = badgeOf(card);
    await expect(badge).toHaveText("88");
    await expect(badge).toHaveCSS("background-color", GREEN);
    await expect(card.getByText(FAKE_SUMMARY, { exact: true })).toBeVisible();
    await expect(tagsOf(card)).toHaveText(FAKE_TAGS);
    expect(scoreTaskPayloads()).toHaveLength(1);
  });

  test("a new job whose read is queued shows Waiting with no Score button, and after the worker has run its score, The job and Pay and benefits @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    const { id } = seedReadJob({
      key: "waiting",
      title: "Waiting Role",
      isScored: false,
    });
    withDatabase((database) => {
      expect(queueDeepReadForPassedPosting(database, id, new Date())).toBe(
        true,
      );
    });
    await startSignedIn(page);
    await page.goto("/");
    const card = cardOf(page, "Waiting Role");
    await expect(card.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(scoreButton(card)).toHaveCount(0);
    expect(scoreTaskPayloads()).toEqual([]);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expect(badgeOf(cardOf(page, "Waiting Role"))).toHaveText("88");
    await expect(
      cardOf(page, "Waiting Role").getByText("Waiting", { exact: true }),
    ).toHaveCount(0);
    await page.goto(`/jobs/${String(id)}`);
    await expect(
      summaryCard(page).getByRole("heading", { level: 2 }),
    ).toHaveText(["The job", "Pay and benefits"]);
  });

  test("with two jobs waiting for a score it scores both, each through the prompt cache, and Search shows both scores @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    for (const [key, title] of [
      ["first-waiting", "First Waiting"],
      ["second-waiting", "Second Waiting"],
    ]) {
      const { id } = seedReadJob({ key, title, isScored: false });
      seedScoreTask(id, "queued");
    }
    await startSignedIn(page);

    await runWorkerUntilIdle();

    expect(scoringCallCacheTokens()).toEqual([
      { cache_write_tokens: 0, cache_read_tokens: 2500 },
      { cache_write_tokens: 0, cache_read_tokens: 2500 },
    ]);
    await page.goto("/");
    await expect(badgeOf(cardOf(page, "First Waiting"))).toHaveText("88");
    await expect(badgeOf(cardOf(page, "Second Waiting"))).toHaveText("88");
  });

  test("Score queues a task that ignores the budget, the card shows Waiting, and after the worker runs it shows the badge @smoke", async ({
    page,
  }) => {
    const [row] = seedPostings([
      posting({ key: "score-me", title: "Score Me", location: "Remote" }),
    ]);
    seedProfileVersion();
    await startSignedIn(page);
    await page.goto("/");
    const card = cardOf(page, "Score Me");

    await scoreButton(card).click();

    await expect(card.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(page).toHaveURL("/");
    await expect(scoreButton(card)).toHaveCount(0);
    expect(scoreTaskPayloads()).toEqual([
      { postingId: row.id, ignoreBudget: true },
    ]);

    await runWorkerUntilIdle();
    await page.goto("/");
    await expect(badgeOf(cardOf(page, "Score Me"))).toHaveText("88");
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`Score from ${name} changes nothing @smoke`, async ({ page }) => {
      seedPostings([
        posting({ key: "score-me", title: "Score Me", location: "Remote" }),
      ]);
      seedProfileVersion();
      await startSignedIn(page);
      await page.goto("/");
      const card = cardOf(page, "Score Me");

      const answered = await pressFromOrigin(page, origin, () =>
        scoreButton(card).click(),
      );

      expect(answered).toBe(status);
      await page.goto("/");
      await expect(
        cardOf(page, "Score Me").getByText("Not scored."),
      ).toBeVisible();
      expect(scoreTaskPayloads()).toEqual([]);
    });
  }

  test("over the model budget the worker skips the score, the card says so, and Score runs it anyway @smoke", async ({
    page,
  }) => {
    seedModelSpend(
      TEST_DAILY_CAP_DOLLARS *
        MICRODOLLARS_PER_DOLLAR *
        new Date().getUTCDate() +
        MICRODOLLARS_PER_DOLLAR,
      2,
    );
    seedProfileVersion();
    seedPostings([
      posting({ key: "over", title: "Over Budget", location: "Remote" }),
    ]);
    await startSignedIn(page);

    await runWorkerUntilIdle();

    await page.goto("/");
    const card = cardOf(page, "Over Budget");
    await expect(card.getByText("Not scored.")).toBeVisible();
    await expect(card.getByText(SKIPPED_TEXT)).toBeVisible();

    await scoreButton(card).click();
    await expect(card.getByText("Waiting", { exact: true })).toBeVisible();
    await runWorkerUntilIdle();
    await page.goto("/");
    await expect(badgeOf(cardOf(page, "Over Budget"))).toHaveText("88");
  });
});

test.describe("saving the first profile", () => {
  test.use({ viewport: LAPTOP });

  test("queues a score for each scorable posting and none for a missing one, and a second save queues none @smoke", async ({
    page,
  }) => {
    const [first, second] = seedPostings([
      posting({ key: "first", title: "First", location: "Remote" }),
      posting({ key: "second", title: "Second", location: "Remote" }),
    ]);
    seedPostings(
      [posting({ key: "missing", title: "Missing", location: "Remote" })],
      "missing",
    );
    await startSignedIn(page);
    await page.goto("/profile");
    const save = async (salary: string, versions: number) => {
      await field(page, "Lowest salary").fill(salary);
      await saveButton(page).click();
      await expect.poll(() => listProfileVersions()).toHaveLength(versions);
    };

    await save("150000", 1);

    expect(scoreTaskPayloads()).toEqual([
      { postingId: first.id },
      { postingId: second.id },
    ]);

    await page.reload();
    await save("160000", 2);

    expect(scoreTaskPayloads()).toHaveLength(2);
  });
});

test.describe("Settings, Model spend, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("ends with Postings scored and this month's count", async ({ page }) => {
    await startSignedIn(page);
    await page.goto("/settings");
    const section = page.getByRole("region", {
      name: "Model spend",
      exact: true,
    });
    const row = section
      .locator("div")
      .filter({ hasText: /^Postings scored\d+$/ });
    await expect(row).toHaveText("Postings scored0");

    withDatabase((database) => {
      for (let call = 0; call < SCORED_CALLS; call += 1) {
        recordModelCall(database, {
          feature: "scoring",
          provider: "anthropic",
          model: "claude-opus-5-5",
          inputTokens: 3000,
          outputTokens: 1000,
          costMicrodollars: 32_000,
          postingId: undefined,
          createdAt: new Date().toISOString(),
        });
      }
    });
    await page.goto("/settings");

    await expect(row).toHaveText(`Postings scored${String(SCORED_CALLS)}`);
    const rows = section.locator("dl > div");
    await expect(rows.last()).toHaveText(
      `Postings scored${String(SCORED_CALLS)}`,
    );
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});
