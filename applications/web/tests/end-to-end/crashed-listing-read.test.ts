import { expect } from "@playwright/test";
import { posting, seedPostingToRead, test } from "./database-state.ts";
import { makeReadTaskDue } from "./failed-reads.ts";
import { retryButton, unreadCard } from "./job-page-screen.ts";
import { cards, openFirstJob, startSignedIn } from "./screen-actions.ts";
import { runWorkerOnce } from "./test-server.ts";

// The fake listing client has no fixture for this address, so reading it
// throws.
const UNLISTED_ADDRESS = "https://jobs.example.test/no-fixture-for-this-one";
const READ_TRIES = 3;
const FAILED_RUN_STATUS = 1;
const OK_RUN_STATUS = 0;

test("a posting whose read crashes three times shows in Unverified with The page could not be read, and its page says Could not be read with no Retry @smoke", async ({
  page,
}) => {
  seedPostingToRead(
    posting({
      key: "crash",
      title: "Platform Engineer",
      company: "Kestrel Works",
      url: UNLISTED_ADDRESS,
    }),
  );
  await startSignedIn(page);

  // The mail check is due first and goes ahead of the read.
  const mailCheck = await runWorkerOnce();
  expect(mailCheck.status, mailCheck.output).toBe(OK_RUN_STATUS);

  for (let attempt = 1; attempt <= READ_TRIES; attempt += 1) {
    const run = await runWorkerOnce();
    expect(run.status, run.output).toBe(FAILED_RUN_STATUS);
    makeReadTaskDue();
  }

  await page.goto("/?view=unverified");
  const card = cards(page).filter({ hasText: "Platform Engineer" });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(
    "The page could not be read. No more tries.",
  );
  await openFirstJob(page);
  await expect(unreadCard(page).getByRole("heading")).toHaveText(
    "Could not be read",
  );
  await expect(retryButton(unreadCard(page))).toHaveCount(0);
});
