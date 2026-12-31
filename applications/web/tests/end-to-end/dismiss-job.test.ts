import { expect } from "@playwright/test";
import { posting, seedSavedJobs, test } from "./database-state.ts";
import { countJobs } from "./job-counts.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  changeTo,
  LAPTOP,
  openFirstJob,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

test.use({ viewport: LAPTOP });

const EMPTY_COUNTS = {
  new: 0,
  unverified: 0,
  saved: 0,
  reviewing: 0,
  applied: 0,
  interviewing: 0,
  offer: 0,
  closed: 0,
  low: 0,
};

test("picking Dismissed removes the job from Saved, and every count is 0 @smoke", async ({
  page,
}) => {
  seedSavedJobs([
    posting({
      key: "design",
      title: "Design Engineer",
      company: "Halcyon Health",
      location: "Remote",
    }),
  ]);
  await startSignedIn(page);
  await page.goto("/?view=saved");
  await openFirstJob(page);

  await changeTo(page, "Dismissed");

  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  expect(new URL(page.url()).search).toBe("?view=saved");
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Search 0",
    "Saved 0",
    ...PAGE_LINKS,
  ]);
  await expect(page.getByText("Design Engineer")).toHaveCount(0);
  expect(countJobs()).toEqual(EMPTY_COUNTS);
});
