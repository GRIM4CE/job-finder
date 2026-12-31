import { type Locator, type Page, expect } from "@playwright/test";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import {
  minutesAgo,
  posting,
  seedListingIndustry,
  seedPostings,
  seedProfileVersion,
} from "./database-state.ts";
import { seedScore } from "./read-job-state.ts";
import { cards, startSignedIn } from "./screen-actions.ts";

const BADGE_NAME = /^Worth applying \d+\. Show the three scores\.$/;

export const GREEN = "rgb(36, 91, 55)";
export const GRAY = "rgb(74, 83, 92)";
export const RED = "rgb(165, 40, 0)";
export const BADGE_RIGHT_TOLERANCE = 2;
export const SCORED_SUMMARY =
  "Own the editor and sharing features end to end in a small product team.";
export const SCORED_TAGS = ["TypeScript", "React", "Node", "Postgres"];

export function badgeOf(card: Locator): Locator {
  return card.getByRole("button", { name: BADGE_NAME });
}

export function tagsOf(card: Locator): Locator {
  return card.getByRole("list", { name: "Technologies" }).getByRole("listitem");
}

export function cardOf(page: Page, title: string): Locator {
  return cards(page).filter({
    has: page.getByRole("heading", { name: title, exact: true }),
  });
}

export function scoreButton(card: Locator): Locator {
  return card.getByRole("button", { name: "Score", exact: true });
}

export async function expectPopoverShown(
  card: Locator,
  isShown: boolean,
): Promise<void> {
  for (const [label, number] of [
    ["Can do", "91"],
    ["Want it", "86"],
    ["Worth applying", "88"],
  ]) {
    const row = card.getByText(label, { exact: true });
    if (isShown) {
      await expect(row).toBeVisible();
      await expect(row.locator("xpath=ancestor::div[1]")).toContainText(number);
    } else {
      await expect(row).toBeHidden();
    }
  }
  await expect(badgeOf(card)).toHaveAttribute(
    "aria-expanded",
    isShown ? "true" : "false",
  );
}

export async function startWithThreeScores(page: Page): Promise<void> {
  const rows = seedPostings([
    posting({
      key: "high",
      title: "High Score",
      location: "Remote",
      firstSeenAt: minutesAgo(5),
    }),
    posting({
      key: "middle",
      title: "Middle Score",
      location: "Remote",
      firstSeenAt: minutesAgo(30),
    }),
    posting({
      key: "low",
      title: "Low Score",
      location: "Remote",
      firstSeenAt: minutesAgo(90),
    }),
  ]);
  seedProfileVersion();
  seedListingIndustry(rows[0].id, "Software");
  seedScore(rows[0].id, 88, { summary: SCORED_SUMMARY });
  seedTechnologyRead(rows[0].id, SCORED_TAGS);
  seedScore(rows[1].id, 70);
  seedScore(rows[2].id, 54);
  await startSignedIn(page);
  await page.goto("/");
}
