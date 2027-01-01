import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import {
  findOwnerListing,
  markOwnerLinkMissing,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import { expect, type Locator, type Page } from "@playwright/test";
import { minutesAgo, posting, withDatabase } from "./database-state.ts";
import { seedFailedRead } from "./failed-reads.ts";
import { addressOf, unreadCard } from "./job-page-screen.ts";
import { addLinkButton, linkPopUp, REFUSED_LINK } from "./replace-posting.ts";
import { expectSamePage } from "./screen-actions.ts";

export const TITLE = "Platform Engineer";
export const COMPANY = "Kestrel Works";
// A key's first part ties the jobs of one company together.
export const UNREAD_KEY = "kestrel works|platform engineer";
// How far from the middle of its words the button takes a press on a phone.
export const TOUCH_REACH = 21;

// A job from an alert whose page could not be read, with no more tries.
export function seedUnread(
  key = UNREAD_KEY,
  title = TITLE,
  error = siteAnsweredMessage(429),
): number {
  return seedFailedRead(
    posting({
      key,
      title,
      company: COMPANY,
      location: "Remote",
      url: "https://jobs.example.com/unread",
    }),
    { error },
  ).id;
}

// Enough cards that the list scrolls, all older than the job under test.
export function seedOtherJobs(count: number): void {
  for (let number = 1; number <= count; number += 1) {
    seedFailedRead(
      posting({
        key: `other-${String(number)}`,
        title: `Job ${String(number).padStart(2, "0")}`,
        firstSeenAt: minutesAgo(number + 10),
      }),
      { error: siteAnsweredMessage(503) },
    );
  }
}

// As the worker leaves a link it could not read, without running it.
export function failOwnerLink(postingId: number): void {
  withDatabase((database) => {
    saveWaitingLink(database, postingId, REFUSED_LINK, new Date());
    markOwnerLinkMissing(database, {
      postingId,
      url: REFUSED_LINK,
      errorText: siteAnsweredMessage(503),
    });
  });
}

export function storedRow(id: number) {
  return withDatabase((database) => findOwnerListing(database, id));
}

export function fieldIn(popUp: Locator, label: string): Locator {
  return popUp.getByLabel(label, { exact: true });
}

// The line under the link field, the first of the pop-up's two.
export function linkLine(popUp: Locator): Locator {
  return popUp.getByRole("status").first();
}

export function closeButton(popUp: Locator): Locator {
  return popUp.getByRole("button", { name: "Close", exact: true });
}

export async function openPopUp(within: Page | Locator, page: Page) {
  await addLinkButton(within).click();
  const popUp = linkPopUp(page);
  await expect(popUp).toBeVisible();
  return popUp;
}

// A place on the dimmed page: the corner is outside the pop-up at any width.
export async function pressDimmedPage(page: Page): Promise<void> {
  await page.mouse.click(4, 4);
}

export async function expectReadJob(
  page: Page,
  address: string,
): Promise<void> {
  await expect(unreadCard(page)).toHaveCount(0);
  await expect(linkPopUp(page)).toHaveCount(0);
  expect(addressOf(page)).toBe(address);
  await expectSamePage(page);
}

// Which of the four places around the button's words the button answers at.
export async function pressedAround(button: Locator): Promise<boolean[]> {
  await button.scrollIntoViewIfNeeded();
  return button.evaluate((element, reach) => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return [
      [0, -reach],
      [0, reach],
      [-reach, 0],
      [reach, 0],
    ].map(
      ([right, down]) =>
        document.elementFromPoint(x + right, y + down) === element,
    );
  }, TOUCH_REACH);
}
