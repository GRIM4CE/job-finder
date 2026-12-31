// A build whose PDF did not match the resume, as the Resume tab shows it.
import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { RESUME_FAILURE_REASONS } from "@job-finder/database/resume-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import {
  addResume,
  DESCRIPTION,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
} from "./resumes.ts";
import { runWorkerUntilIdle } from "./screen-actions.ts";

test("a resume whose PDF did not match says so, and Rebuild gives one that downloads @smoke", async ({
  page,
}) => {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await withDatabaseWhile(async (database) => {
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      state: "failed",
      lastError: RESUME_FAILURE_REASONS.pdfMismatch,
    });
  });
  await openJob(page, id, "?tab=resume");
  const card = resumeCard(page);
  const download = card.getByRole("link", { name: "Download PDF" });
  const reason = card.getByText("A line in the PDF did not match the resume.", {
    exact: true,
  });

  await expect(reason).toBeVisible();
  await expect(download).toHaveCount(0);

  await card.getByRole("button", { name: "Rebuild" }).click();
  await expect(reason).toHaveCount(0);
  await runWorkerUntilIdle();

  await expect(download).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
  const downloading = page.waitForEvent("download");
  await download.click();
  const file = await readFile(await (await downloading).path());
  expect(file.toString("latin1", 0, 4)).toBe("%PDF");
});
