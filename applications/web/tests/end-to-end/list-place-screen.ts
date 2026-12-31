import { expect, type Locator, type Page } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedSavedJobs,
} from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  moveSavedJob,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";

const TOLERANCE_PIXELS = 2;
// The card scrolled to, far enough down that the first is out of view.
const TOP_CARD = 5;
// How far above that card the window starts, under the gap between two cards.
const ABOVE_CARD_PIXELS = 4;
export const LONG_LIST = 22;
const LOW_SCORE = 40;

export type Shown = { readonly title: string; readonly top: number };

// "Job 01" is the newest, so it is first.
export function title(number: number): string {
  return `Job ${String(number).padStart(2, "0")}`;
}

export function newPostings(count: number) {
  return Array.from({ length: count }, (_unused, index) =>
    posting({
      key: `job-${String(index + 1)}`,
      title: title(index + 1),
      firstSeenAt: minutesAgo(index + 1),
    }),
  );
}

export function seedMatches(count = LONG_LIST): void {
  seedPostings(newPostings(count));
}

// The job moved last is first in Applied, so "Job 01" is moved last.
export function seedApplied(): void {
  seedSavedJobs(newPostings(LONG_LIST));
  for (let number = LONG_LIST; number > 0; number -= 1) {
    moveSavedJob(`job-${String(number)}`, "applied");
  }
}

export function seedLow(): void {
  for (let number = 1; number <= LONG_LIST; number += 1) {
    seedReadJob({
      key: `low-${String(number)}`,
      title: title(number),
      worthApplying: LOW_SCORE,
      postedAt: minutesAgo(number),
    });
  }
}

export function cardsInView(page: Page): Promise<Shown[]> {
  return page.getByRole("main").evaluate((main) =>
    [...main.querySelectorAll("li h2 a")]
      .map((link) => {
        const box = (link.closest("li") ?? link).getBoundingClientRect();
        const { top, bottom } = box;
        return { title: link.textContent, top, bottom };
      })
      .filter(({ top, bottom }) => bottom > 0 && top < window.innerHeight)
      .map(({ title: name, top }) => ({ title: name, top })),
  );
}

export function scrollDistance(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

// Two frames on, when whatever scrolls after a list is drawn has done so.
async function waitForFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

// Scrolls the list, and waits until it has kept a place, which shows that the
// page is ready. It returns the cards then in view.
export async function scrollDown(page: Page): Promise<Shown[]> {
  await expect(cards(page).nth(TOP_CARD)).toBeVisible();
  await expect
    .poll(async () => {
      await cards(page)
        .nth(TOP_CARD)
        .evaluate((card, above) => {
          window.scrollTo(0, 0);
          const { top } = card.getBoundingClientRect();
          window.scrollTo(0, top - above);
        }, ABOVE_CARD_PIXELS);
      await waitForFrames(page);
      return page.evaluate(() => sessionStorage.length);
    })
    .toBeGreaterThan(0);
  await expect(cards(page).first()).not.toBeInViewport();
  return cardsInView(page);
}

// A press of the mouse where the title is on the screen: Playwright's own click
// could scroll the list first.
export async function pressCard(page: Page, name: string): Promise<void> {
  const box = await boxOf(
    cardOf(page, name)
      .getByRole("heading", { level: 2 })
      .getByRole("link")
      .locator("span"),
  );
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
  await expect(
    page.getByRole("heading", { level: 2, name, exact: true }),
  ).toBeVisible();
}

// The greatest distance of a card from where it stood.
async function greatestShift(page: Page, before: Shown[]): Promise<number> {
  const now = await cardsInView(page);
  return Math.max(
    ...before.map(({ title: name, top }) => {
      const card = now.find((shown) => shown.title === name);
      return card === undefined ? Infinity : Math.abs(card.top - top);
    }),
  );
}

export async function expectPlace(page: Page, before: Shown[]): Promise<void> {
  await expect
    .poll(() => greatestShift(page, before))
    .toBeLessThanOrEqual(TOLERANCE_PIXELS);
  await waitForFrames(page);
  expect(await greatestShift(page, before)).toBeLessThanOrEqual(
    TOLERANCE_PIXELS,
  );
  expect(await scrollDistance(page)).toBeGreaterThan(0);
}

// The job pressed is the first in view. Once it has left the list, the next
// card that was in view stands where it stood.
export async function expectNextCardInPlace(
  page: Page,
  before: Shown[],
): Promise<void> {
  const [left, next] = before;
  await expect(cardOf(page, left.title)).toHaveCount(0);
  await expectPlace(page, [next]);
}

export async function expectTop(page: Page): Promise<void> {
  await waitForFrames(page);
  await expect.poll(() => scrollDistance(page)).toBe(0);
}

export function backLink(page: Page, list: string): Locator {
  return page.getByRole("link", { name: `Back to ${list}`, exact: true });
}

export function pageButton(page: Page, name: "Save" | "Dismiss"): Locator {
  return page.getByRole("main").getByRole("button", { name, exact: true });
}

export async function saveOnPage(page: Page): Promise<void> {
  await pageButton(page, "Save").click();
  await expect(statusSelect(page)).toHaveValue("saved");
}

// Waits until React has the element, so that a press or Back is the router's.
export async function waitForReact(target: Locator): Promise<void> {
  const handle = await target.elementHandle();
  await target
    .page()
    .waitForFunction(
      (element) =>
        element !== null &&
        Object.keys(element).some((key) => key.startsWith("__react")),
      handle,
    );
}

// Lets the page load again and waits until its link back is ready for Back.
export async function reloadJobPage(page: Page, list: string): Promise<void> {
  await page.reload();
  await waitForReact(backLink(page, list));
}

export async function openList(page: Page, address: string): Promise<void> {
  await startSignedIn(page);
  await page.goto(address);
}

// Scrolls the list, opens the first job in view and comes back by the link to
// the same place. It returns the cards that were in view.
export async function expectKeptByLink(
  page: Page,
  list: string,
  address: string,
): Promise<Shown[]> {
  const before = await scrollDown(page);
  await pressCard(page, before[0].title);
  await backLink(page, list).click();
  await expect(page).toHaveURL(address);
  await expectPlace(page, before);
  return before;
}
