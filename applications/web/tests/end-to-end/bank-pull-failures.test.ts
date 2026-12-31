import { expect } from "@playwright/test";
import {
  dateAndClockText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { EARLIER_PULL, setEarlierPullTime, test } from "./database-state.ts";
import {
  expectLine,
  publishFakeResumeFile,
  pullBankOnPage,
  pullButton,
  rowValues,
} from "./portfolio-file.ts";
import { GRAY, RED } from "./score-screen.ts";
import { startSignedIn } from "./screen-actions.ts";
import { SERVER_NUMBER } from "./test-server.ts";

test.describe("Settings, Bank pull, with a file that cannot be used", () => {
  test("an unknown version keeps the last good copy until a good file is pulled @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
    await pullBankOnPage(page);
    setEarlierPullTime();
    await page.reload();
    const lastGood = [
      "1.0.0",
      dateAndClockText(EARLIER_PULL, serverTimeZone()),
      "6",
    ];
    await expect(rowValues(page)).toHaveText(lastGood);

    publishFakeResumeFile(SERVER_NUMBER, "unknown-major-version-resume");
    await pullButton(page).click();

    await expectLine(
      page,
      "Job Finder can't read this version of the file.",
      RED,
    );
    await expect(rowValues(page)).toHaveText(lastGood);

    publishFakeResumeFile(SERVER_NUMBER, "republished-resume");
    await pullButton(page).click();

    await expectLine(page, "Updated from 1.0.0 to 1.1.0.", GRAY);
  });
});
