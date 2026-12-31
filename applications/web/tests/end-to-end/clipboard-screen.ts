import { type Locator, type Page, expect } from "@playwright/test";
import { COMPANY, seedFullJob, TITLE } from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import { startSignedIn } from "./screen-actions.ts";

export const COPIED = "Copied";
export const COULD_NOT_COPY = "Could not copy";

export async function startOnMatches(page: Page) {
  const job = seedFullJob({ isSaved: false });
  await startSignedIn(page);
  return { job, card: cardOf(page, TITLE) };
}

export function headingOf(card: Locator): Locator {
  return card.getByRole("heading", { level: 2 });
}

export function titleText(card: Locator, title = TITLE): Locator {
  return headingOf(card).getByText(title, { exact: true });
}

export function companyLine(card: Locator): Locator {
  return card.locator("p").filter({ hasText: COMPANY }).first();
}

export function copyTitle(card: Locator): Locator {
  return card.getByRole("button", { name: "Copy title", exact: true });
}

export function copyCompany(card: Locator): Locator {
  return card.getByRole("button", { name: "Copy company name", exact: true });
}

export function liveRegion(line: Locator): Locator {
  return line.locator("[aria-live]");
}

export async function clipboardText(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

export async function refuseClipboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    navigator.clipboard.writeText = () =>
      Promise.reject(new DOMException("Refused.", "NotAllowedError"));
  });
}

export async function allowClipboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (navigator.clipboard as { writeText?: unknown }).writeText;
  });
}

// How many messages the live region has been given since this call.
export async function countAnnouncements(
  live: Locator,
): Promise<() => Promise<number>> {
  const region = await live.elementHandle();
  await region?.evaluate((element) => {
    const log: string[] = [];
    Object.assign(window, { announcements: log });
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          log.push(node.textContent ?? "");
        }
      }
    }).observe(element, { childList: true });
  });
  return () =>
    live
      .page()
      .evaluate(
        () =>
          (Reflect.get(window, "announcements") as string[] | undefined)
            ?.length ?? 0,
      );
}

export async function expectShown(
  button: Locator,
  isShown: boolean,
): Promise<void> {
  await expect(button).toHaveCSS("opacity", isShown ? "1" : "0");
  await expect(button).toHaveCSS("pointer-events", isShown ? "auto" : "none");
}
