import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  cards,
  moveFirstJob,
  openFirstJob,
  pickStatus,
  pressFromOrigin,
  seedJobWithStatus,
  sidebar,
  startSignedIn,
  startWithOneSavedJob,
  statusSelect,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

test("moving the job to Applied and then to Rejected ends with Applied 0 and Closed 1, and the Closed view shows Rejected after applying, today, and the job's select shows Rejected @smoke", async ({
  page,
}) => {
  seedJobWithStatus("design", "applied");
  await startSignedIn(page);
  await moveFirstJob(page, "applied", "Rejected");

  await page.goto("/?view=applied");
  await expect(page.getByText("Nothing here yet.")).toBeVisible();
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Search 0",
    "Applied 0",
    "Closed 1",
    ...PAGE_LINKS,
  ]);
  await sidebar(page).getByRole("link", { name: "Closed 1" }).click();
  await page.waitForURL((url) => url.search === "?view=closed");
  await expect(cards(page)).toHaveCount(1);
  await expect(
    cards(page).getByText("Rejected after applying, today"),
  ).toBeVisible();

  await openFirstJob(page);

  await expect(statusSelect(page)).toHaveValue("rejected");
});

test.describe("the change status action, closing", () => {
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`leaves the job open for a request with ${name} @smoke`, async ({
      page,
    }) => {
      await startWithOneSavedJob(page);
      await openFirstJob(page);

      const answered = await pressFromOrigin(page, origin, () =>
        pickStatus(page, "Rejected"),
      );

      expect(answered).toBe(status);
      await page.goto("/?view=saved");
      await expect(cards(page)).toHaveCount(1);
      await expect(sidebar(page).getByRole("link")).toHaveText([
        "Search 0",
        "Saved 1",
        ...PAGE_LINKS,
      ]);
    });
  }
});
