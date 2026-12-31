import { type Locator, type Page } from "@playwright/test";

// One of App quality's parts, in the laptop's list or the phone's row.
export function partLink(page: Page, name: string): Locator {
  return page
    .getByRole("navigation", { name: "App quality parts", exact: true })
    .getByRole("link", { name, exact: true });
}

export function qualityCard(page: Page, name: string): Locator {
  return page.getByRole("region", { name, exact: true });
}
