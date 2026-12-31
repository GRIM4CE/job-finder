import { expect, type Page } from "@playwright/test";
import { partLink, qualityCard } from "./quality-screen.ts";
import { test } from "./database-state.ts";
import {
  boxOf,
  chooseEntry,
  currentEntries,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  menuButton,
  openMenu,
  PHONE,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

const PATH = "/analytics/app-quality";

function card(page: Page) {
  return qualityCard(page, "Reading postings");
}

async function expectEmptyCard(page: Page): Promise<void> {
  await expect(card(page).locator("p")).toHaveText([
    "Too few saved jobs to judge yet.",
    "0 of the 20 it needs.",
  ]);
  await expect(card(page).getByRole("term")).toHaveText([
    "Knockouts missed",
    "Postings read",
    "Reads that failed",
    "Asks that fit no skill name",
  ]);
  await expect(card(page).getByRole("definition")).toHaveText([
    "0",
    "0",
    "0",
    "0 in 100",
  ]);
}

test.describe(`App quality at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("opens from the sidebar, listed under Analytics, and is the current link", async ({
    page,
  }) => {
    const link = (name: string) =>
      sidebar(page).getByRole("link", { name, exact: true });
    await startSignedIn(page);
    await link("Analytics").click();
    await page.waitForURL((url) => url.pathname === "/analytics");

    await link("App quality").click();

    await page.waitForURL((url) => url.pathname === PATH);
    await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText(
      "App quality",
    );
    const analytics = await boxOf(link("Analytics"));
    const overview = await boxOf(link("Overview"));
    const secondPage = await boxOf(link("App quality"));
    expect(overview.y).toBeGreaterThanOrEqual(analytics.y + analytics.height);
    expect(secondPage.y).toBeGreaterThanOrEqual(overview.y + overview.height);
    await partLink(page, "Reading").click();
    await expectEmptyCard(page);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});

test.describe(`App quality at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("opens from the header's menu under Analytics, and the button reads App quality", async ({
    page,
  }) => {
    await startSignedIn(page);
    await chooseEntry(page, "Analytics");
    await page.waitForURL((url) => url.pathname === "/analytics");

    await chooseEntry(page, "App quality");

    await page.waitForURL((url) => url.pathname === PATH);
    await expect(menuButton(page, "App quality")).toBeVisible();
    await openMenu(page);
    await expect(currentEntries(page)).toHaveText("App quality");
    await page.keyboard.press("Escape");
    await partLink(page, "Reading").click();
    await expectEmptyCard(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

test("App quality shows the sign-in screen with no session @smoke", async ({
  page,
}) => {
  await startSignedIn(page);
  await forgetSession(page);

  await page.goto(PATH);

  await expectSignInScreen(page);
});
