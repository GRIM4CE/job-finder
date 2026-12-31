import { expect, type Locator, type Page } from "@playwright/test";
import { cardNamed } from "./job-page-screen.ts";
import { field, runWorkerUntilIdle, saveButton } from "./screen-actions.ts";

// The fake listing client's site refuses this one.
export const REFUSED_LINK = "https://www.linkedin.com/jobs/view/9000000101/";

// The replace card's title, and the name of its field.
export const REPLACE_TITLE = "Link to the company's posting";

export type TypedPosting = {
  readonly title: string;
  readonly company: string;
  readonly description: string;
};

// The card with the form. The card above it has a Save button of its own.
export function replaceCard(page: Page): Locator {
  return cardNamed(page, REPLACE_TITLE);
}

// The card at the top of a page, by its title.
export function topCard(page: Page, title: string): Locator {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

export function replaceSave(page: Page): Locator {
  return saveButton(replaceCard(page));
}

export async function fillReplacement(
  page: Page,
  typed: Partial<TypedPosting>,
): Promise<void> {
  for (const [label, value] of [
    ["Title", typed.title],
    ["Company", typed.company],
    ["Description", typed.description],
  ] as const) {
    if (value !== undefined) {
      await field(page, label).fill(value);
    }
  }
}

export function linkField(page: Page): Locator {
  // The card has the same name, so the field is asked for as a text box.
  return replaceCard(page).getByRole("textbox", {
    name: REPLACE_TITLE,
    exact: true,
  });
}

export function readButton(page: Page): Locator {
  return replaceCard(page).getByRole("button", { name: "Read", exact: true });
}

export function readingButton(page: Page): Locator {
  return replaceCard(page).getByRole("button", {
    name: "Reading",
    exact: true,
  });
}

export async function pressRead(page: Page, link: string): Promise<void> {
  await linkField(page).fill(link);
  await readButton(page).click();
}

// The form is there only after a link failed or a posting was typed.
export async function failLink(page: Page): Promise<void> {
  await pressRead(page, REFUSED_LINK);
  await expect(readingButton(page)).toBeDisabled();
  await runWorkerUntilIdle();
  await expect(field(page, "Title")).toBeVisible();
}

export async function openReplaceForm(
  page: Page,
  postingId: number,
): Promise<void> {
  await page.goto(`/jobs/${String(postingId)}/replace`);
  await expect(linkField(page)).toBeVisible();
  if ((await field(page, "Title").count()) === 0) {
    await failLink(page);
  }
}

// Opens the replace page, fills in the form and sends it.
export async function replacePostingOnPage(
  page: Page,
  posting: TypedPosting & { readonly id: number },
): Promise<void> {
  const address = `/jobs/${String(posting.id)}`;
  await openReplaceForm(page, posting.id);
  await fillReplacement(page, posting);
  await replaceSave(page).click();
  await page.waitForURL((url) => url.pathname === address);
}
