import { expect, type Page } from "@playwright/test";
import {
  posting,
  seedPostings,
  seedSavedJobs,
  test,
} from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  boxOf,
  changeTo,
  expectSamePage,
  LAPTOP,
  markPage,
  openFirstJob,
  seedJobWithStatus,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

function link(page: Page, name: string) {
  return sidebar(page).getByRole("link", { name, exact: true });
}

function lines(page: Page) {
  return sidebar(page).getByRole("separator");
}

function current(page: Page) {
  return sidebar(page).locator('[aria-current="page"]');
}

function pageHeading(page: Page, name: string) {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

function seedOneJobInEach() {
  seedPostings([posting({ key: "match", title: "Match" })]);
  seedSavedJobs([posting({ key: "saved", title: "Saved job" })]);
  seedJobWithStatus("applied", "applied");
  seedJobWithStatus("rejected", "rejected");
}

test.describe(`the sections in the sidebar at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("with no job at all, they are Search 0, Analytics, Profile and Settings with one line between, and no Jobs label", async ({
    page,
  }) => {
    await startSignedIn(page);

    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      ...PAGE_LINKS,
    ]);
    await expect(lines(page)).toHaveCount(1);
    await expect(sidebar(page).getByText("Jobs")).toHaveCount(0);
    const lineBox = await boxOf(lines(page));
    const newBox = await boxOf(link(page, "Search 0"));
    const profileBox = await boxOf(link(page, "Profile"));
    expect(lineBox.y).toBeGreaterThan(newBox.y + newBox.height);
    expect(lineBox.y + lineBox.height).toBeLessThan(profileBox.y);
  });

  test("with a match, a saved, an applied and a rejected job, they list those sections with a line before Closed and one after it, and pressing Closed or Applied opens it @smoke", async ({
    page,
  }) => {
    seedOneJobInEach();
    await startSignedIn(page);

    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 1",
      "Saved 1",
      "Applied 1",
      "Closed 1",
      ...PAGE_LINKS,
    ]);
    await expect(lines(page)).toHaveCount(2);
    const [newBox, savedBox, appliedBox, closedBox, profileBox] =
      await Promise.all(
        ["Search 1", "Saved 1", "Applied 1", "Closed 1", "Profile"].map(
          (name) => boxOf(link(page, name)),
        ),
      );
    const beforeClosed = await boxOf(lines(page).first());
    const afterClosed = await boxOf(lines(page).last());
    const bottomOf = (box: { y: number; height: number }) => box.y + box.height;
    expect(savedBox.y).toBeGreaterThan(bottomOf(newBox));
    expect(appliedBox.y).toBeGreaterThan(bottomOf(savedBox));
    expect(beforeClosed.y).toBeGreaterThan(bottomOf(appliedBox));
    expect(closedBox.y).toBeGreaterThan(bottomOf(beforeClosed));
    expect(afterClosed.y).toBeGreaterThan(bottomOf(closedBox));
    expect(profileBox.y).toBeGreaterThan(bottomOf(afterClosed));

    await link(page, "Closed 1").click();

    await page.waitForURL((url) => url.search === "?view=closed");
    await expect(link(page, "Closed 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(current(page)).toHaveCount(1);

    await link(page, "Applied 1").click();

    await page.waitForURL((url) => url.search === "?view=applied");
    await expect(link(page, "Applied 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(current(page)).toHaveCount(1);
  });

  test("on the page of a saved job Saved is current, after the status changes to Applied there Applied 1 is current and Saved is gone, and after Rejected Closed is current on the same page, also after a reload", async ({
    page,
  }) => {
    seedSavedJobs([posting({ key: "saved", title: "Saved job" })]);
    await startSignedIn(page);
    await page.goto("/?view=saved");
    await openFirstJob(page);
    await markPage(page);

    await expect(pageHeading(page, "Saved")).toBeVisible();
    await expect(link(page, "Saved 1")).toHaveAttribute("aria-current", "page");
    await expect(current(page)).toHaveCount(1);

    await changeTo(page, "Applied");

    await expect(link(page, "Applied 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(current(page)).toHaveCount(1);
    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      "Applied 1",
      ...PAGE_LINKS,
    ]);

    await changeTo(page, "Rejected");

    await expect(link(page, "Closed 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(pageHeading(page, "Closed")).toBeVisible();
    await expectSamePage(page);
    await page.reload();

    await expect(link(page, "Closed 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(current(page)).toHaveCount(1);
    await expect(lines(page)).toHaveCount(2);
  });

  test("on Settings and Profile only one link is current, and on the Job not found page nothing is current and the heading is Jobs", async ({
    page,
  }) => {
    seedSavedJobs([posting({ key: "saved", title: "Saved job" })]);
    await startSignedIn(page);

    await page.goto("/settings");

    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      "Saved 1",
      ...PAGE_LINKS,
      "General",
      "Bank pull",
      "Technology pairs",
      "Term swaps",
    ]);
    await expect(current(page)).toHaveText("General");

    await page.goto("/profile");

    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      "Saved 1",
      "Analytics",
      "Profile",
      "About you",
      "Resume material",
      "Improve your skills",
      "Improve your resume",
      "Settings",
    ]);
    await expect(current(page)).toHaveText("About you");

    const answer = await page.goto("/jobs/99999");

    expect(answer?.status()).toBe(404);
    await expect(page.getByText("Job not found")).toBeVisible();
    await expect(pageHeading(page, "Jobs")).toBeVisible();
    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      "Saved 1",
      ...PAGE_LINKS,
    ]);
    await expect(current(page)).toHaveCount(0);
  });
});
