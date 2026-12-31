import { expect } from "@playwright/test";
import { test, withDatabase } from "./database-state.ts";
import {
  connectGmail,
  runWorker,
  runWorkerUntilIdle,
  startSignedIn,
  expectShownList,
} from "./screen-actions.ts";
import { copyAlertEmails } from "./test-server.ts";

const BUILT_IN_ALERT = "built-in-job-alert.eml";

function waitingListings(): number {
  return withDatabase(
    (database) =>
      (
        database
          .prepare(
            "SELECT count(*) AS waiting FROM listing WHERE read_status = 'waiting'",
          )
          .get() as { waiting: number }
      ).waiting,
  );
}

test.describe("the first good job shows before the others are read", () => {
  test("after the alert is read and two more worker runs Search shows one job, and all three once the worker is idle @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await connectGmail(page);
    copyAlertEmails([BUILT_IN_ALERT]);
    await runWorker();

    await runWorker();
    await runWorker();

    await page.goto("/");
    await expectShownList(page, "Matches 1");
    expect(waitingListings()).toBe(2);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expectShownList(page, "Matches 3");
  });
});
