import { expect, type Page } from "@playwright/test";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import { scoreTaskPayloads } from "./read-job-state.ts";
import {
  cardNamed,
  headerCard,
  openJob,
  seedFullJob,
  summaryCard,
} from "./job-page-screen.ts";
import { badgeOf, scoreButton } from "./score-screen.ts";
import {
  cards,
  expectNoSidewaysScroll,
  jobTab,
  LAPTOP,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";

const HEADINGS = ["The job", "Pay and benefits"];

function filterOut(postingId: number): void {
  withDatabase((database) =>
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Cannot apply from here.",
      createdAt: new Date().toISOString(),
    }),
  );
}

// The fake Claude client's answer: one item under The job and two under Pay and
// benefits. Its other two lists are not shown.
async function expectScoreAndSections(page: Page): Promise<void> {
  await expect(badgeOf(headerCard(page))).toHaveText("88");
  await expect(
    cardNamed(page, "Score").getByText("Worth applying", { exact: true }),
  ).toBeVisible();
  const summary = summaryCard(page);
  await expect(summary.getByRole("heading", { level: 2 })).toHaveText(HEADINGS);
  await expect(summary.getByRole("listitem")).toHaveCount(2);
  await expect(summary.getByText("Not stated", { exact: true })).toHaveCount(0);
  await expect(headerCard(page).getByText("Not scored.")).toHaveCount(0);
  await expect(scoreButton(headerCard(page))).toHaveCount(0);
}

test.describe(`the Score button on the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("a saved job that was read and has no score shows Not scored and Score, then Waiting on the same tab, and after the worker has run the badge, the Score card and the two sections @smoke", async ({
    page,
  }) => {
    const { id } = seedFullJob({ isScored: false, isSaved: true });
    filterOut(id);
    seedProfileVersion();
    await openJob(page, id, "?tab=description");
    const header = headerCard(page);

    await expect(header.getByText("Not scored.")).toBeVisible();
    await expect(scoreButton(header)).toBeVisible();
    await expect(header.getByText("Waiting")).toHaveCount(0);
    await expectNoSidewaysScroll(page, LAPTOP.width);

    await scoreButton(header).click();

    await expect(header.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(scoreButton(header)).toHaveCount(0);
    await expect(header.getByText("Not scored.")).toHaveCount(0);
    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);
    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(scoreTaskPayloads()).toEqual([
      { postingId: id, ignoreBudget: true },
    ]);

    await runWorkerUntilIdle();
    await page.goto(`/jobs/${String(id)}`);

    await expectScoreAndSections(page);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });

  test("the card of a saved job with no score has no badge, no Waiting and no Score button", async ({
    page,
  }) => {
    seedFullJob({ isScored: false, isSaved: true });
    seedProfileVersion();
    await startSignedIn(page);
    await page.goto("/?view=saved");

    const card = cards(page).first();
    await expect(card).toBeVisible();
    await expect(card.getByText("Waiting")).toHaveCount(0);
    await expect(card.getByText("Not scored.")).toHaveCount(0);
    await expect(scoreButton(card)).toHaveCount(0);
    await expect(badgeOf(card)).toHaveCount(0);
  });
});
