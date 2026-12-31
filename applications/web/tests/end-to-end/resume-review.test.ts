import { expect, type Locator, type Page } from "@playwright/test";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import {
  finishReview,
  REVIEW_RESUME_TASK_KIND,
} from "@job-finder/database/review-finding-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  ALL_OF_THE_ALLOWANCE,
  seedModelSpend,
  seedProfileVersion,
  test,
  withDatabase,
  withDatabaseWhile,
} from "./database-state.ts";
import { failTaskForGood } from "./failed-tasks.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  cardNamed,
  gapsCard,
  openJob,
  resumeCard,
  seedFullJob,
} from "./job-page-screen.ts";
import { savedNotes } from "./owner-notes-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSamePage,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  markPage,
  PHONE,
  pressFromOrigin,
  runWorker,
  runWorkerUntilIdle,
  saveCard,
  startSignedIn,
} from "./screen-actions.ts";
import {
  addResume,
  commentOf,
  DESCRIPTION,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
} from "./resumes.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const REVIEWING = "Reviewing the resume.";
const SKIPPED = "Skipped: over the model budget.";
const UNSENT_NOTE = "Name the framework.";
// A check of the mail, the second read and the build, each a run of the worker.
const MOST_RUNS_TO_BUILD = 6;

const FOUR = [
  commentOf("missing_keyword", "The posting asks for GraphQL."),
  commentOf(
    "awkward_wording",
    "The summary's second sentence is hard to read.",
  ),
  commentOf("weak_fit", "The summary says little about design tools."),
  commentOf(
    "repetition",
    "The page weight bullet repeats the number of the checkout bullet just before it.",
  ),
];

function reviewCard(page: Page): Locator {
  return cardNamed(page, "Review");
}

function reviewStateOf(postingId: number): unknown {
  return withDatabase(
    (database) =>
      database
        .prepare(
          `SELECT resume.review_state FROM resume
             JOIN saved_job ON saved_job.id = resume.saved_job_id
            WHERE saved_job.posting_id = ?`,
        )
        .get(postingId)?.review_state,
  );
}

// A worker takes one task a run, so the review is left waiting.
async function buildWithReviewWaiting(postingId: number): Promise<void> {
  for (let run = 0; run < MOST_RUNS_TO_BUILD; run += 1) {
    if (reviewStateOf(postingId) === "waiting") {
      return;
    }
    await runWorker();
  }
  throw new Error("No resume was built.");
}

// A saved job with a built resume of one bank bullet and the review given.
// Returns the posting's id.
async function seedReviewedJob(
  review: NonNullable<Parameters<typeof addResume>[1]["review"]>,
): Promise<number> {
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await withDatabaseWhile(async (database) => {
    const [bullet] = findOrAddBankBullets(database, {
      bankVersionId: getNewestBankVersion(database)?.id ?? 0,
      bullets: [{ key: "lumen-weight", text: "Cut page weight by 40%." }],
      now: new Date(),
    });
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      review,
      content: {
        jobs: [
          {
            heading: "Senior UI Engineer",
            dates: null,
            lines: [{ bankBulletId: bullet.id, text: "Cut page weight." }],
          },
        ],
        projects: [],
      },
    });
  });
  return id;
}

function retryButton(page: Page): Locator {
  return reviewCard(page).getByRole("button", { name: "Retry", exact: true });
}

function reviewTasks(): unknown[] {
  return withDatabase((database) =>
    database.prepare("SELECT id FROM task WHERE kind = 'review_resume'").all(),
  );
}

// The fake client never refuses a review, so its task is failed here as the
// worker fails one for good, with its failure step.
function failWaitingReview(): void {
  withDatabase((database) => {
    failTaskForGood(
      database,
      REVIEW_RESUME_TASK_KIND,
      "The AI did not answer.",
      new Date(),
      ({ payload }) => {
        const { resumeId } = JSON.parse(payload) as { resumeId: number };
        finishReview(database, resumeId, { state: "failed" });
      },
    );
  });
}

// The heading and the box under it, with no "Your notes" while there is no note.
async function expectBoxAlone(card: Locator): Promise<void> {
  await expect(card).toHaveText("Review");
  const box = card.getByRole("textbox", { name: "Your note" });
  await expect(box).toBeVisible();
  const heading = await boxOf(card.getByRole("heading", { name: "Review" }));
  expect((await boxOf(box)).y).toBeGreaterThanOrEqual(
    heading.y + heading.height,
  );
  await expect(card.getByRole("region", { name: "Your notes" })).toHaveCount(0);
}

async function expectFakeComments(card: Locator): Promise<void> {
  await expect(card.getByText("2 comments", { exact: true })).toBeVisible({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
  await expect(card.getByRole("listitem")).toContainText([
    "Weak fit",
    "Missing keyword",
  ]);
  await expect(card.getByText(REVIEWING)).toHaveCount(0);
}

test.describe(`a resume's review at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is waited for after the build, then shows its count and comments without a reload @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedReadJob({ key: "review", description: DESCRIPTION });
    await startSignedIn(page);
    await saveCard(page);
    await buildWithReviewWaiting(id);
    await page.goto(`/jobs/${String(id)}?tab=resume`);
    const card = reviewCard(page);
    await expect(card.getByText(REVIEWING, { exact: true })).toBeVisible();
    await expect(card.getByText(/comment/)).toHaveCount(0);
    await markPage(page);

    await runWorkerUntilIdle();

    await expectFakeComments(card);
    await expectSamePage(page);
  });

  test("that fails for good says so with Retry, without a reload", async ({
    page,
  }) => {
    const id = await seedReviewedJob("waiting");
    await openJob(page, id, "?tab=resume");
    const card = reviewCard(page);
    await expect(card.getByText(REVIEWING, { exact: true })).toBeVisible();
    await markPage(page);

    failWaitingReview();

    await expect(
      card.getByText("The review could not be done. Retry"),
    ).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
    await expect(retryButton(page)).toBeVisible();
    await expectSamePage(page);
  });

  test("leaves a note being typed in its card, unsent, when its comments arrive", async ({
    page,
  }) => {
    const id = await seedReviewedJob("waiting");
    await openJob(page, id, "?tab=resume");
    const card = reviewCard(page);
    const box = card.getByRole("textbox", { name: "Your note" });
    await expect(card.getByText(REVIEWING, { exact: true })).toBeVisible();
    await box.fill(UNSENT_NOTE);
    await markPage(page);

    await runWorkerUntilIdle();

    await expectFakeComments(card);
    await expect(box).toHaveValue(UNSENT_NOTE);
    await expect(box).toBeFocused();
    expect(savedNotes()).toEqual([]);
    await expectSamePage(page);
  });

  test("that was skipped is asked for with Retry, and runs past the used budget @smoke", async ({
    page,
  }) => {
    const id = await seedReviewedJob({ state: "over_budget" });
    seedModelSpend(ALL_OF_THE_ALLOWANCE, 1);
    await openJob(page, id, "?tab=resume");
    const card = reviewCard(page);
    await expect(card.getByText(`${SKIPPED} Retry`)).toBeVisible();

    await card.getByRole("button", { name: "Retry" }).click();

    await expect(card.getByText(REVIEWING, { exact: true })).toBeVisible();
    await runWorkerUntilIdle();
    await expectFakeComments(card);
  });

  test("Retry without a session queues nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const id = await seedReviewedJob({ state: "failed" });
    await openJob(page, id, "?tab=resume");
    await expect(retryButton(page)).toBeVisible();
    await forgetSession(page);

    await retryButton(page).click();

    await expectSignInScreen(page);
    expect(reviewTasks()).toEqual([]);
    expect(reviewStateOf(id)).toBe("failed");
  });

  for (const [name, origin] of OUTSIDE_REQUESTS) {
    test(`asks for no review on a Retry from ${name} @smoke`, async ({
      page,
    }) => {
      const id = await seedReviewedJob({ state: "failed" });
      await openJob(page, id, "?tab=resume");

      await pressFromOrigin(page, origin, () => retryButton(page).click());

      expect(reviewTasks()).toEqual([]);
      expect(reviewStateOf(id)).toBe("failed");
    });
  }

  test("holds its heading and the box alone for a resume built before reviews", async ({
    page,
  }) => {
    const id = await seedReviewedJob("none");

    await openJob(page, id, "?tab=resume");

    await expect(gapsCard(page)).toBeVisible();
    await expectBoxAlone(reviewCard(page));
  });
});

test.describe(`a resume with no review at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("has a Review card of the box alone, and the resume standing alone has none", async ({
    page,
  }) => {
    const id = await seedReviewedJob("none");
    await openJob(page, id, "?tab=resume");
    await expect(gapsCard(page)).toBeVisible();
    await expectBoxAlone(reviewCard(page));

    await page.goto(`/jobs/${String(id)}?tab=resume&open=resume`);

    await expect(resumeCard(page)).toBeVisible();
    await expect(reviewCard(page)).toHaveCount(0);
  });

  test("that has comments shows none beside the resume standing alone", async ({
    page,
  }) => {
    const id = await seedReviewedJob({ state: "done", findings: FOUR });

    await openJob(page, id, "?tab=resume&open=resume");

    await expect(resumeCard(page)).toBeVisible();
    await expect(reviewCard(page)).toBeHidden();
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`four comments at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`stand under Gaps, their count at the right and a divider between them${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      const id = await seedReviewedJob({ state: "done", findings: FOUR });

      await openJob(page, id, "?tab=resume");

      const card = reviewCard(page);
      const comments = card.getByRole("listitem");
      await expect(comments).toHaveText([
        `Missing keyword${FOUR[0].note}`,
        `Awkward wording${FOUR[1].note}`,
        `Weak fit${FOUR[2].note}`,
        `Repetition${FOUR[3].note}`,
      ]);
      const [gaps, review] = [await boxOf(gapsCard(page)), await boxOf(card)];
      expect(review.y).toBeGreaterThanOrEqual(gaps.y + gaps.height);
      expect(review.x).toBe(gaps.x);
      expect(review.width).toBe(gaps.width);

      const heading = await boxOf(
        card.getByRole("heading", { name: "Review" }),
      );
      const count = await boxOf(card.getByText("4 comments", { exact: true }));
      expect(count.x).toBeGreaterThan(heading.x + heading.width);
      // As far from the card's right edge as the heading is from its left.
      expect(review.x + review.width - (count.x + count.width)).toBeCloseTo(
        heading.x - review.x,
        0,
      );

      await expect(comments.first()).toHaveCSS("border-top-width", "0px");
      for (const index of [1, 2, 3]) {
        await expect(comments.nth(index)).toHaveCSS("border-top-width", "1px");
      }
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}
