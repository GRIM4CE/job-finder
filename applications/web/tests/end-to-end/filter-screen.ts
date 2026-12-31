import { type Locator, type Page, expect } from "@playwright/test";

// The filter icon over a list of Search, named "Filters" or "Filters, 2 on".
export function filtersButton(page: Page): Locator {
  return page.getByRole("button", { name: /^Filters/ });
}

// The menu that opens under the icon: the three lists and the two switches.
export function filtersMenu(page: Page): Locator {
  return page.locator("#search-filters");
}

export function hideAgenciesSwitch(page: Page): Locator {
  return filtersMenu(page).getByRole("switch", {
    name: "Hide agencies",
    exact: true,
  });
}

export function hideContractsSwitch(page: Page): Locator {
  return filtersMenu(page).getByRole("switch", {
    name: "Hide contracts",
    exact: true,
  });
}

export async function openFilters(page: Page): Promise<void> {
  const button = filtersButton(page);
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }
  await expect(filtersMenu(page)).toBeVisible();
}

// Escape shuts it and leaves the focus on the icon.
export async function closeFilters(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(filtersMenu(page)).toBeHidden();
}

// For example "Unverified 1": the line of that list in the menu.
export function listLink(page: Page, optionText: string): Locator {
  return filtersMenu(page).getByRole("link", {
    name: optionText,
    exact: true,
  });
}

export async function pickList(page: Page, optionText: string): Promise<void> {
  await openFilters(page);
  await listLink(page, optionText).click();
}

// The open list's name and count over the cards, for example "Matches 3".
export function listRowName(page: Page, optionText: string): Locator {
  return page
    .getByRole("main")
    .locator("p")
    .filter({ hasText: new RegExp(`^${optionText}$`) });
}
