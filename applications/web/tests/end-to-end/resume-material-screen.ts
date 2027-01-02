import { expect, type Locator, type Page } from "@playwright/test";
import { publishFakeResumeFile, pullBankOnPage } from "./portfolio-file.ts";
import { startSignedIn } from "./screen-actions.ts";
import { SERVER_NUMBER } from "./test-server.ts";

export const PAGE_PATH = "/profile/resume-material";
export const TECHNOLOGY_TINT = "rgb(220, 237, 241)";
export const SKILL_TINT = "rgb(225, 234, 219)";
export const CAN_LEAD_TINT = "rgb(237, 228, 215)";
export const BODY_TEXT = "rgb(58, 66, 74)";
export const MUTED_TEXT = "rgb(74, 83, 92)";
export const PARTS = [
  "All bullets 9",
  "Lumen Audio 6",
  "Keystone Realty 2",
  "Projects 1",
  "Summaries 16",
  "Skills 17",
  "Education 1",
  "Location 1",
];
const LUMEN_BULLETS = [
  "Built a video feed that doubled conversion on the song page [in React].",
  "Created the design system four product teams build on, with [React | Vue] components.",
  "Cut page weight by 40% by splitting bundles.",
  "Wrote the end-to-end suite that gates every release.",
  "Set a page weight budget that each release is checked against.",
  "Trimmed the page weight of the player by loading cover art late.",
];
const KEYSTONE_BULLETS = [
  "Built the map view that most searches start from.",
  "Led a team of four to replace the agent portal.",
];
const TRAIL_MAP_BULLETS = ["Made a trail map that works with no signal."];
export const CARD_NAMES = ["Lumen Audio", "Keystone Realty", "Trail Map"];

export function parts(page: Page): Locator {
  return page.getByRole("navigation", { name: "Bank parts", exact: true });
}

export function part(page: Page, name: string): Locator {
  return parts(page).getByRole("link", { name, exact: true });
}

export function headings(page: Page): Locator {
  return page.getByRole("main").getByRole("heading", { level: 2 });
}

export function card(page: Page, name: string): Locator {
  return page.getByRole("main").getByRole("article", { name, exact: true });
}

// A card's own list: a bullet's tags are a list inside one of its entries.
function entries(container: Locator): Locator {
  return container.getByRole("list").first().locator(":scope > li");
}

export function sentences(container: Locator): Locator {
  return entries(container).getByRole("paragraph");
}

export function bulletOf(page: Page, words: string): Locator {
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: words });
}

// A bullet's year and tags.
export function facts(bullet: Locator): Locator {
  return bullet.getByRole("listitem");
}

export function tag(container: Locator, name: string): Locator {
  return container.getByText(name, { exact: true });
}

export async function pullAndOpen(
  page: Page,
  address = PAGE_PATH,
): Promise<void> {
  publishFakeResumeFile(SERVER_NUMBER, "republished-resume");
  await startSignedIn(page);
  await pullBankOnPage(page);
  await page.goto(address);
}

export async function pickPart(page: Page, name: string): Promise<void> {
  await part(page, name).click();
  await expect(part(page, name)).toHaveAttribute("aria-current", "page");
}

export async function expectAllBullets(page: Page): Promise<void> {
  await expect(part(page, "All bullets 9")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(headings(page)).toHaveText(CARD_NAMES);
  await expect(sentences(card(page, "Lumen Audio"))).toHaveText(LUMEN_BULLETS);
  await expect(sentences(card(page, "Keystone Realty"))).toHaveText(
    KEYSTONE_BULLETS,
  );
  await expect(sentences(card(page, "Trail Map"))).toHaveText(
    TRAIL_MAP_BULLETS,
  );
}

export async function expectKeystoneOnly(page: Page): Promise<void> {
  await expect(part(page, "Keystone Realty 2")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(parts(page).locator('[aria-current="page"]')).toHaveCount(1);
  await expect(headings(page)).toHaveText(["Keystone Realty"]);
  await expect(sentences(card(page, "Keystone Realty"))).toHaveText(
    KEYSTONE_BULLETS,
  );
  await expect(page.getByRole("main").getByRole("paragraph")).toHaveText([
    /^Version 1\.1\.0, pulled /,
    ...KEYSTONE_BULLETS,
  ]);
}

// Each run of words in a sentence, with the color it is drawn in.
export function wordColors(sentence: Locator) {
  return sentence.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const runs: [string, string][] = [];
    while (walker.nextNode()) {
      const run = walker.currentNode;
      const parent = run.parentElement ?? element;
      runs.push([run.textContent ?? "", getComputedStyle(parent).color]);
    }
    return runs;
  });
}
