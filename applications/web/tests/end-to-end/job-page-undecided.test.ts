import { expect } from "@playwright/test";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import {
  minutesAgo,
  posting,
  seedPostings,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedFullJob } from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import {
  cards,
  jobTab,
  jobTabs,
  LAPTOP,
  startSignedIn,
} from "./screen-actions.ts";

const NOT_FOUND_TEXT =
  "There is no page for this job. It may have been dismissed or filtered out, or its listing has not been tried yet.";

// The address of each job: an id, or what is no id at all.
function seedNotFoundJobs(): Record<string, string> {
  const dismissed = seedFullJob({ key: "dismissed", isSaved: false });
  withDatabase((database) => {
    insertDismissedJob(database, dismissed.id, new Date().toISOString());
  });
  const [waiting] = seedPostings([posting({ key: "waiting" })], "waiting");
  return {
    "a dismissed job": String(dismissed.id),
    "a job whose listing is waiting": String(waiting.id),
    "an id no job has": "99999",
    "an id that is not a number": "abc",
  };
}

test.describe(`a job with no page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("answers Job not found, with the new text, for each case @smoke", async ({
    page,
  }) => {
    const jobs = seedNotFoundJobs();
    await startSignedIn(page);

    for (const [name, address] of Object.entries(jobs)) {
      const answer = await page.goto(`/jobs/${address}`);

      expect(answer?.status(), name).toBe(404);
      await expect(page.getByText("Job not found"), name).toBeVisible();
      await expect(page.getByText(NOT_FOUND_TEXT), name).toBeVisible();
      await expect(jobTabs(page), name).toHaveCount(0);
    }
  });
});

test.describe(`the link back at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("from page 2 of Matches with 21 matches, Back to Search returns to that page, also after the tab was changed", async ({
    page,
  }) => {
    const rows = seedPostings(
      Array.from({ length: 21 }, (_, index) =>
        posting({
          key: `job-${String(index)}`,
          title: `Job ${String(index + 1).padStart(2, "0")}`,
          firstSeenAt: minutesAgo(index + 1),
        }),
      ),
    );
    const last = rows[20];
    await startSignedIn(page);
    await page.goto("/?view=new&page=2");

    await cardOf(page, "Job 21")
      .getByText(/Northwind Labs/)
      .click({ force: true });

    await expect(page).toHaveURL(`/jobs/${String(last.id)}?view=new&page=2`);
    await expect(
      page.getByRole("link", { name: "Back to Search", exact: true }),
    ).toHaveAttribute("href", "/?view=new&page=2");

    await jobTab(page, "Description").click();
    await expect(page).toHaveURL(
      `/jobs/${String(last.id)}?view=new&page=2&tab=description`,
    );
    await page
      .getByRole("link", { name: "Back to Search", exact: true })
      .click();

    await expect(page).toHaveURL("/?view=new&page=2");
    await expect(cards(page)).toHaveCount(1);
  });
});
