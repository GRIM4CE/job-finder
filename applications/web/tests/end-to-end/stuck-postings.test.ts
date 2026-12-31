import { expect } from "@playwright/test";
import { insertWaitingListing } from "@job-finder/database/listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { minutesAgo, posting, test, withDatabase } from "./database-state.ts";
import { cards, runWorkerUntilIdle, startSignedIn } from "./screen-actions.ts";

// The fake listing client answers this with a page its Built In reader reads.
const READABLE_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
const OLD_WORKER_MESSAGE = 'No handler for the task kind "read_listing".';
const TRIES = 3;

function seedStuckPosting(): void {
  withDatabase((database) => {
    const { id } = insertPosting(
      database,
      posting({
        key: "stuck",
        title: "Platform Engineer",
        company: "Kestrel Works",
        location: "Remote",
        url: READABLE_ADDRESS,
      }),
    );
    insertWaitingListing(database, id, minutesAgo(1));
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, last_error, created_at, finished_at)
         VALUES ('read_listing', ?, 'failed', ?, ?, ?, ?, ?)`,
      )
      .run(
        JSON.stringify({ postingId: id }),
        TRIES,
        minutesAgo(1),
        OLD_WORKER_MESSAGE,
        minutesAgo(1),
        minutesAgo(0),
      );
  });
}

test("a waiting job with only a failed read task is missing from Search, and shows once the worker has run @smoke", async ({
  page,
}) => {
  seedStuckPosting();
  await startSignedIn(page);
  await page.goto("/");
  await expect(
    cards(page).filter({ hasText: "Platform Engineer" }),
  ).toHaveCount(0);

  await runWorkerUntilIdle();

  await page.goto("/");
  await expect(
    cards(page).filter({ hasText: "Platform Engineer" }),
  ).toHaveCount(1);
});
