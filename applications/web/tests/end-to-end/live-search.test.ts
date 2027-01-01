import { expect, type Page } from "@playwright/test";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import {
  claimDueTask,
  completeTask,
  failTask,
} from "@job-finder/database/task-queries";
import {
  posting,
  seedPostings,
  seedPostingToRead,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import {
  closeFilters,
  filtersMenu,
  listLink,
  openFilters,
} from "./filter-screen.ts";
import { seedReadJob, seedScore, seedScoreTask } from "./read-job-state.ts";
import { badgeOf, cardOf, scoreButton } from "./score-screen.ts";
import {
  cards,
  connectGmail,
  expectListOption,
  expectSamePage,
  expectShownList,
  expectTitles,
  LAPTOP,
  markPage,
  runWorkerUntilIdle,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { copyAlertEmails } from "./test-server.ts";

const BUILT_IN_ALERT = "built-in-job-alert.eml";
const ALERT_TITLES = [
  "Product Engineer",
  "Senior Frontend Engineer, Clinical Tools",
  "Senior Frontend Engineer, Scheduling & Intake",
];
// The fake listing client refuses the first address and reads the second.
const REFUSED_ADDRESS = "https://www.linkedin.com/jobs/view/9000000101/";
const READABLE_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
const LOW_SCORE = 54;
// A failed try is put back for a minute later, so each claim is made after it.
const RETRY_WAIT_MILLISECONDS = 120_000;
const SCORE_TRIES = 3;

test.use({ viewport: LAPTOP });

async function openSearch(page: Page, address = "/"): Promise<void> {
  await startSignedIn(page);
  await page.goto(address);
}

function searchLink(page: Page, count: number) {
  return sidebar(page).getByRole("link", {
    name: `Search ${String(count)}`,
    exact: true,
  });
}

// A job on Matches that has no score yet, with its task queued.
function seedWaitingJob(key: string, title: string): number {
  seedProfileVersion();
  const { id } = seedReadJob({ key, title, isScored: false });
  seedScoreTask(id, "queued");
  return id;
}

// Takes the score task as the worker does, at a time when it is due.
function claimScoreTask(at: Date) {
  const task = withDatabase((database) =>
    claimDueTask(database, at, [SCORE_POSTING_TASK_KIND]),
  );
  if (task === undefined) {
    throw new Error("No score task is due.");
  }
  return task;
}

function failScoreTaskForGood(): void {
  for (let tried = 0; tried < SCORE_TRIES; tried += 1) {
    const at = new Date(Date.now() + tried * RETRY_WAIT_MILLISECONDS);
    const task = claimScoreTask(at);
    withDatabase((database) => failTask(database, task, "Made-up error.", at));
  }
}

function scoreAs(postingId: number, worthApplying: number): void {
  const task = claimScoreTask(new Date());
  seedScore(postingId, worthApplying);
  withDatabase((database) => completeTask(database, task, new Date()));
}

test("brings the jobs of a mail check to an empty Search by itself @smoke", async ({
  page,
}) => {
  await startSignedIn(page);
  await connectGmail(page);
  copyAlertEmails([BUILT_IN_ALERT]);
  await page.goto("/");
  await expect(page.getByText("No new jobs")).toBeVisible();
  await expectShownList(page, "Matches 0");
  await markPage(page);

  await runWorkerUntilIdle();

  await expect(cards(page)).toHaveCount(ALERT_TITLES.length);
  for (const title of ALERT_TITLES) {
    await expect(cardOf(page, title)).toBeVisible();
  }
  await expectShownList(page, "Matches 3");
  await expect(searchLink(page, ALERT_TITLES.length)).toBeVisible();
  await expect(page.getByText("No new jobs")).toHaveCount(0);
  await expectSamePage(page);
});

test("turns a Waiting badge into the score by itself", async ({ page }) => {
  seedWaitingJob("waiting", "Waiting Role");
  await openSearch(page);
  const card = cardOf(page, "Waiting Role");
  await expect(card.getByText("Waiting", { exact: true })).toBeVisible();
  await markPage(page);

  await runWorkerUntilIdle();

  await expect(badgeOf(card)).toHaveText("88");
  await expect(card.getByText("Waiting", { exact: true })).toHaveCount(0);
  await expectSamePage(page);
});

test("shows the Score badge by itself once a score fails for good", async ({
  page,
}) => {
  seedWaitingJob("failing", "Failing Role");
  await openSearch(page);
  const card = cardOf(page, "Failing Role");
  await expect(card.getByText("Waiting", { exact: true })).toBeVisible();
  await markPage(page);

  failScoreTaskForGood();

  await expect(scoreButton(card)).toBeVisible();
  await expect(card.getByText("The score could not be made.")).toBeVisible();
  await expect(card.getByText("Waiting", { exact: true })).toHaveCount(0);
  await expectSamePage(page);
});

test("moves a job scored under 60 from Matches to Low scores by itself", async ({
  page,
}) => {
  seedReadJob({ key: "stays", title: "Stays" });
  const id = seedWaitingJob("leaves", "Leaves");
  await openSearch(page);
  await expect(cardOf(page, "Leaves")).toBeVisible();
  await expectShownList(page, "Matches 2");
  await expectListOption(page, "Low scores 0");
  await markPage(page);

  scoreAs(id, LOW_SCORE);

  await expectTitles(page, ["Stays"]);
  await expectShownList(page, "Matches 1");
  await expectListOption(page, "Low scores 1");
  await expectSamePage(page);
});

test("shows a posting on Unverified by itself when its first read fails", async ({
  page,
}) => {
  seedPostingToRead(
    posting({
      key: "refused",
      title: "Platform Engineer",
      url: REFUSED_ADDRESS,
    }),
  );
  await openSearch(page, "/?view=unverified");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expectShownList(page, "Unverified 0");
  await markPage(page);

  await runWorkerUntilIdle();

  await expect(cardOf(page, "Platform Engineer")).toContainText(
    "LinkedIn refused the page. One more try in about an hour.",
  );
  await expectShownList(page, "Unverified 1");
  await expectSamePage(page);
});

test("keeps the filter menu open, with new counts, when a job arrives", async ({
  page,
}) => {
  // With no profile, so that the pay filter passes what the worker reads next.
  seedPostings([
    posting({ key: "there", title: "Already There", location: "Remote" }),
  ]);
  await openSearch(page);
  await openFilters(page);
  await expect(listLink(page, "Matches 1")).toBeVisible();
  await markPage(page);
  seedPostingToRead(
    posting({
      key: "arrives",
      title: "Arrives",
      location: "Remote",
      url: READABLE_ADDRESS,
    }),
  );

  await runWorkerUntilIdle();

  await expect(listLink(page, "Matches 2")).toBeVisible();
  await expect(filtersMenu(page)).toBeVisible();
  await expect(cards(page)).toHaveCount(2);
  await closeFilters(page);
  await expectSamePage(page);
});
