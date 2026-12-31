import { expect, type Page } from "@playwright/test";
import { minutesAgo, test } from "./database-state.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import { PAGE_LINKS, PROFILE_LINKS } from "./page-links.ts";
import {
  boxOf,
  currentEntries,
  expectNoSidewaysScroll,
  LAPTOP,
  menuButton,
  menuEntry,
  openMenu,
  PHONE,
  pagesMenu,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { leaveSidebar, sidebarAtRest } from "./sidebar-motion.ts";

const TOP_LINKS = ["Search 0", ...PAGE_LINKS];
const SETTINGS_PAGES = [
  "General",
  "Bank pull",
  "Technology pairs",
  "Term swaps",
];
const SETTINGS_LINKS = [...TOP_LINKS, ...SETTINGS_PAGES];
const MINUTES_SINCE_MAIL_CHECK = 6;
const SHORT_WINDOW = { width: LAPTOP.width, height: 320 };

function sidebarLink(page: Page, name: string) {
  return sidebar(page).getByRole("link", { name, exact: true });
}

function currentLinks(page: Page) {
  return sidebar(page).locator('[aria-current="page"]');
}

function tabs(page: Page) {
  return page.getByRole("navigation", { name: "Settings pages", exact: true });
}

async function expectMenuListing(
  page: Page,
  links: readonly string[],
): Promise<void> {
  await openMenu(page);
  await expect(pagesMenu(page).getByRole("link")).toHaveText(links);
  await expectNoSidewaysScroll(page, PHONE.width);
}

test.describe(`a section's pages at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("General, Bank pull, Technology pairs and Term swaps are listed under Settings only while Settings is open, and the open one is the only current link", async ({
    page,
  }) => {
    seedConnectedGmail({ lastPolledAt: minutesAgo(MINUTES_SINCE_MAIL_CHECK) });
    await startSignedIn(page);
    await expect(sidebar(page).getByRole("link")).toHaveText(TOP_LINKS);

    await sidebarLink(page, "Settings").click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(sidebar(page).getByRole("link")).toHaveText(SETTINGS_LINKS);
    await expect(currentLinks(page)).toHaveText("General");
    await expect(tabs(page)).toHaveCount(0);

    await sidebarLink(page, "Bank pull").click();

    await page.waitForURL((url) => url.pathname === "/settings/bank-pull");
    await expect(sidebar(page).getByRole("link")).toHaveText(SETTINGS_LINKS);
    await expect(currentLinks(page)).toHaveText("Bank pull");
    await expect(
      page.getByRole("complementary").getByText(/^Mail /),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeVisible();
    const settings = await boxOf(sidebarLink(page, "Settings"));
    const general = await boxOf(sidebarLink(page, "General"));
    expect(general.y).toBeGreaterThanOrEqual(settings.y + settings.height);

    await sidebarLink(page, "Profile").click();

    await page.waitForURL((url) => url.pathname === "/profile");
    await expect(currentLinks(page)).toHaveText("About you");
    await leaveSidebar(page);
    await expect(sidebar(page).getByRole("link")).toHaveText(PROFILE_LINKS);
  });

  test("a section pressed under another's open pages stays under the pointer, and the other's pages go once the pointer leaves the sidebar", async ({
    page,
  }) => {
    await startSignedIn(page);
    await sidebarLink(page, "Profile").click();
    await page.waitForURL((url) => url.pathname === "/profile");
    await leaveSidebar(page);
    await expect(sidebar(page).getByRole("link")).toHaveText(PROFILE_LINKS);
    const pressedAt = await boxOf(sidebarLink(page, "Settings"));

    await sidebarLink(page, "Settings").click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(currentLinks(page)).toHaveText("General");
    await expect(sidebar(page).getByRole("link")).toHaveText([
      ...PROFILE_LINKS,
      ...SETTINGS_PAGES,
    ]);
    expect((await boxOf(sidebarLink(page, "Settings"))).y).toBe(pressedAt.y);

    await leaveSidebar(page);

    await expect(sidebar(page).getByRole("link")).toHaveText(SETTINGS_LINKS);
    await expect
      .poll(async () => (await boxOf(sidebarLink(page, "Settings"))).y)
      .toBeLessThan(pressedAt.y);
  });
});

test.describe(`a section's pages in a window ${SHORT_WINDOW.height} px tall`, () => {
  test.use({ viewport: SHORT_WINDOW });

  test("the sidebar scrolls to a page below the window, and a page pressed there stays under the pointer", async ({
    page,
  }) => {
    await startSignedIn(page);
    await sidebarLink(page, "Settings").click();
    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(currentLinks(page)).toHaveText("General");
    await sidebarAtRest(page);
    const termSwaps = sidebarLink(page, "Term swaps");
    await expect(termSwaps).not.toBeInViewport();

    await termSwaps.scrollIntoViewIfNeeded();

    await expect(termSwaps).toBeInViewport({ ratio: 1 });
    await expect(sidebar(page).getByRole("link").first()).not.toBeInViewport();
    const pressedAt = await boxOf(termSwaps);

    await termSwaps.click();

    await page.waitForURL((url) => url.pathname === "/settings/term-swaps");
    await expect(currentLinks(page)).toHaveText("Term swaps");
    expect((await boxOf(termSwaps)).y).toBe(pressedAt.y);
  });
});

test.describe(`a section's pages at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the header's menu lists General, Bank pull, Technology pairs and Term swaps under Settings only there, and the button is named for the open page", async ({
    page,
  }) => {
    await startSignedIn(page);
    await expectMenuListing(page, TOP_LINKS);

    await menuEntry(page, "Settings").click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(menuButton(page, "Settings")).toBeVisible();
    await expect(tabs(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Bank pull" })).toHaveCount(0);
    await expectNoSidewaysScroll(page, PHONE.width);
    await expectMenuListing(page, SETTINGS_LINKS);
    await expect(currentEntries(page)).toHaveText("General");

    await menuEntry(page, "Bank pull").click();

    await page.waitForURL((url) => url.pathname === "/settings/bank-pull");
    await expect(menuButton(page, "Bank pull")).toBeFocused();
    await expect(pagesMenu(page)).toBeHidden();
    await expectNoSidewaysScroll(page, PHONE.width);
    await expectMenuListing(page, SETTINGS_LINKS);
    await expect(currentEntries(page)).toHaveText("Bank pull");

    await menuEntry(page, "General").click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(menuButton(page, "Settings")).toBeFocused();
    await expect(
      page.getByRole("region", { name: "Weekly goal" }),
    ).toBeVisible();
  });
});
