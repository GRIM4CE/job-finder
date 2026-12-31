import { queueDeepReadForPassedPosting } from "@job-finder/database/deep-read-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { expect, type Locator, type Page } from "@playwright/test";
import { test, withDatabase } from "./database-state.ts";
import { seedFullJob } from "./job-page-screen.ts";
import { LAPTOP, runWorkerUntilIdle, startSignedIn } from "./screen-actions.ts";

// The control color and the unselected chip color of record 0023.
const BLACK = "rgb(32, 38, 43)";
const UNSELECTED = "rgb(237, 228, 215)";
// Padded past the shortest text that is read.
const DESCRIPTION =
  "- Deep experience with React and its rendering model.".padEnd(
    SHORTEST_READABLE_DESCRIPTION,
    "\nThe team writes things down.",
  );

function chip(page: Page, name: "Haiku" | "Sonnet"): Locator {
  return page
    .getByRole("region", { name: "Posting reader", exact: true })
    .getByRole("button", { name, exact: true });
}

async function expectInUse(
  page: Page,
  used: "Haiku" | "Sonnet",
): Promise<void> {
  const other = used === "Haiku" ? "Sonnet" : "Haiku";
  await expect(chip(page, used)).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, used)).toHaveCSS("background-color", BLACK);
  await expect(chip(page, other)).toHaveAttribute("aria-pressed", "false");
  await expect(chip(page, other)).toHaveCSS("background-color", UNSELECTED);
}

function modelsOfReads(postingId: number): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT model FROM deep_read WHERE posting_id = ?")
      .all(postingId)
      .map(({ model }) => model),
  );
}

test.use({ viewport: LAPTOP });

test("Sonnet pressed in Settings is the black chip after a reload, and the next posting read names claude-sonnet-5-6 @smoke", async ({
  page,
}) => {
  const { id } = seedFullJob({ description: DESCRIPTION });
  await startSignedIn(page);
  await page.goto("/settings");
  await expectInUse(page, "Haiku");

  await chip(page, "Sonnet").click();
  await expectInUse(page, "Sonnet");
  await page.reload();
  await expectInUse(page, "Sonnet");

  withDatabase((database) => {
    queueDeepReadForPassedPosting(database, id, new Date());
  });
  await runWorkerUntilIdle();

  expect(modelsOfReads(id)).toEqual(["claude-sonnet-5-6"]);
});
