import { expect } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { test } from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  LAPTOP,
  menuButton,
  PHONE,
  pagesMenu,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

const PRESS_OUTSIDE_INSET = 20;

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("pressing Escape with the menu open closes it and focus is on the header button", async ({
    page,
  }) => {
    await startSignedIn(page);
    const button = menuButton(page, "Search");
    await button.click();
    await expect(pagesMenu(page)).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Escape");

    await expect(pagesMenu(page)).toBeHidden();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
  });

  test("a press outside the open menu closes it and focus is on the header button", async ({
    page,
  }) => {
    await startSignedIn(page);
    const button = menuButton(page, "Search");
    await button.click();
    await expect(pagesMenu(page)).toBeVisible();

    // The menu covers the left of the page, so the press is at its right edge.
    await page
      .getByRole("main")
      .click({ position: { x: PHONE.width - PRESS_OUTSIDE_INSET, y: 10 } });

    await expect(pagesMenu(page)).toBeHidden();
    await expect(button).toBeFocused();
  });
});

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("a sidebar shows Search, Analytics, Profile and Settings, with Search 0 current, and there is no header menu button @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);

    await expect(sidebar(page)).toBeVisible();
    await expect(sidebar(page).getByRole("link")).toHaveText([
      "Search 0",
      ...PAGE_LINKS,
    ]);
    await expect(
      sidebar(page).getByRole("link", { name: "Search 0" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("banner").getByRole("button")).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Views", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 1, name: "Search" }),
    ).toBeVisible();

    await sidebar(page).getByRole("link", { name: "Settings" }).click();
    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    await expect(
      sidebar(page).getByRole("link", { name: "General" }),
    ).toHaveAttribute("aria-current", "page");
  });
});

test.describe("the Settings page", () => {
  test("with no passkey, opening /settings ends on /setup @smoke", async ({
    page,
  }) => {
    await page.goto("/settings");
    expect(pathOf(page)).toBe("/setup");
  });

  test("a new browser with no cookie that opens /settings ends on /signin @smoke", async ({
    page,
    browser,
  }) => {
    await startSignedIn(page);
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    await freshPage.goto("/settings");
    expect(pathOf(freshPage)).toBe("/signin");
    await freshContext.close();
  });
});
