import { type Page, expect } from "@playwright/test";
import { changeSavedJobStatus } from "@job-finder/database/saved-job-queries";
import { test } from "./database-state.ts";
import {
  minutesAgo,
  posting,
  seedSavedJobs,
  withDatabase,
} from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  cards,
  historyLines,
  LAPTOP,
  openFirstJob,
  sidebar,
  runWorkerUntilIdle,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";

const MINUTES_PER_DAY = 1440;
const APPLIED_LINE = /^Applied [A-Z][a-z]{2} \d{1,2}$/;
const CLOCK_TIME = "\\d{2}:\\d{2}";
const FULL_DATE = "[A-Z][a-z]{2} \\d{1,2}, \\d{4} at " + CLOCK_TIME;

test.use({ viewport: LAPTOP });

function seedAppliedJob(key: string, daysAgo: number): void {
  seedSavedJobs([posting({ key, title: key })]);
  withDatabase((database) => {
    const row = database
      .prepare(
        "SELECT saved_job.id, posting_id FROM saved_job JOIN posting ON posting.id = posting_id WHERE canonical_key = ?",
      )
      .get(key) as { id: number; posting_id: number };
    const at = minutesAgo(daysAgo * MINUTES_PER_DAY);
    changeSavedJobStatus(database, {
      savedJobId: row.id,
      postingId: row.posting_id,
      status: "applied",
      at,
      recordedAt: at,
    });
  });
}

async function startWithSilentJob(page: Page): Promise<void> {
  seedAppliedJob("silent", 31);
  seedAppliedJob("recent", 29);
  await startSignedIn(page);
  await runWorkerUntilIdle();
}

test("after the worker runs, the job applied to 31 days ago is in Closed, with Applied to No response and the note as its first history rows, and the one applied to 29 days ago stays in Applied @smoke", async ({
  page,
}) => {
  await startWithSilentJob(page);

  await page.goto("/?view=closed");

  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Search 0",
    "Applied 1",
    "Closed 1",
    ...PAGE_LINKS,
  ]);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).getByText("silent")).toBeVisible();
  await expect(cards(page).getByText(APPLIED_LINE)).toBeVisible();
  await expect(
    cards(page).getByText("No response after applying, today"),
  ).toBeVisible();
  await expect(statusSelect(cards(page))).toHaveValue("no_response");

  await openFirstJob(page);

  await expect(historyLines(page).first()).toHaveText(
    new RegExp(
      `^Applied to No response${FULL_DATE}Closed by the app after 30 days$`,
    ),
  );
  await expect(historyLines(page).nth(1)).not.toContainText(
    "Closed by the app",
  );
});
