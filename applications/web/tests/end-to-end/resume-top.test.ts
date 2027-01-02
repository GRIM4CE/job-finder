import { expect } from "@playwright/test";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test } from "./database-state.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import {
  DESCRIPTION,
  downloadedFile,
  REFRESH_WAIT_MILLISECONDS,
  unspaced,
} from "./resumes.ts";
import { LAPTOP, runWorkerUntilIdle } from "./screen-actions.ts";

// The posting asks for React and TypeScript, and the fixture's bullets fully
// prove design systems, mentoring and performance.
const SUMMARY =
  "Senior Frontend Engineer with 12 years of shipping web products, lately in React and TypeScript. Builds the components other teams start from, mentors the engineers on a small team and keeps page weight low as a product grows.";

test.describe(`the top of a resume at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is a first sentence and then a fit sentence, on the sheet and in the PDF @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedFullJob({ description: DESCRIPTION });
    await openJob(page, id, "?tab=resume");
    await resumeCard(page)
      .getByRole("button", { name: "Build resume" })
      .click();

    await runWorkerUntilIdle();

    await expect(
      resumeCard(page).getByText(SUMMARY, { exact: true }),
    ).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
    const file = await downloadedFile(page);
    const { lines } = await readPdfLines(new Uint8Array(file));
    const words = lines.map(({ text }) => text).join("");
    expect(unspaced(words)).toContain(unspaced(SUMMARY));
  });
});
