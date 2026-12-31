import { expect, type Locator, type Page } from "@playwright/test";
import { seedTwelveApplicationsThisWeek } from "./analytics-graph-screen.ts";
import { test } from "./database-state.ts";
import { startSignedIn } from "./screen-actions.ts";

const JET_BLACK = "rgb(32, 38, 43)";
const PACIFIC_BLUE = "rgb(70, 177, 201)";

function outcomesCard(page: Page): Locator {
  return page.getByRole("article", { name: "What came of what I sent?" });
}

function rate(page: Page, words: string): Locator {
  return outcomesCard(page).getByRole("listitem").filter({ hasText: words });
}

function barRow(page: Page, label: string): Locator {
  return outcomesCard(page)
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^${label}\\d`) });
}

function barOf(row: Locator): Locator {
  return row.locator("span[aria-hidden] > span");
}

async function expectRate(
  page: Page,
  words: string,
  figure: string,
  countText: string,
): Promise<void> {
  const item = rate(page, words);
  await expect(item.getByText(figure, { exact: true })).toBeVisible();
  await expect(item.getByText(countText, { exact: true })).toBeVisible();
}

test("with 12 applications this week, the card gives the sentence, the four rates, the bars with their colors and the reply note @smoke", async ({
  page,
}) => {
  seedTwelveApplicationsThisWeek();
  await startSignedIn(page);
  await page.goto("/analytics");

  await expect(
    outcomesCard(page).getByRole("heading", {
      level: 2,
      name: "What came of what I sent?",
    }),
  ).toBeVisible();
  await expect(
    outcomesCard(page).getByText(
      "12 applications sent in this range. 4 are still waiting for a reply, so these rates can still rise.",
    ),
  ).toBeVisible();
  await expectRate(page, "got a reply", "58%", "7 of 12");
  await expectRate(page, "reached an interview", "33%", "4 of 12");
  await expectRate(page, "were rejected", "42%", "5 of 12");
  await expectRate(page, "became an offer", "0%", "0 of 12");
  await expect(
    outcomesCard(page).getByRole("heading", {
      level: 3,
      name: "Where they stand today",
    }),
  ).toBeVisible();
  for (const label of [
    "Interviewing now",
    "Still waiting",
    "No response",
    "Rejected, no interview",
    "Rejected after one",
  ]) {
    await expect(barOf(barRow(page, label))).toHaveCSS(
      "background-color",
      label === "Interviewing now" ? JET_BLACK : PACIFIC_BLUE,
    );
  }
  await expect(
    outcomesCard(page).getByText(
      "Reply times show after 10 replies. This range has 7.",
    ),
  ).toBeVisible();
});
