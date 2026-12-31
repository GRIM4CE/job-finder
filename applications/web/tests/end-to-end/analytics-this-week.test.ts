import { expect, type Page } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { seedApplicationHistory, test } from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  currentEntries,
  LAPTOP,
  menuButton,
  PHONE,
  pagesMenu,
  startSignedIn,
} from "./screen-actions.ts";

const PACIFIC_BLUE = "rgb(70, 177, 201)";
const LISTED_PAGES = ["Search 0", ...PAGE_LINKS];

function meter(page: Page) {
  return page.getByRole("meter", { name: "Applications this week" });
}

function nothingToChart(page: Page) {
  return page.getByRole("heading", { name: "Nothing to chart yet" });
}

function seedFourApplicationsAndOneDismissed(): void {
  const now = new Date().toISOString();
  for (let count = 0; count < 3; count += 1) {
    seedApplicationHistory([{ status: "applied", at: now }]);
  }
  seedApplicationHistory([
    { status: "applied", at: now },
    { status: "saved", at: now },
    { status: "applied", at: now },
  ]);
  seedApplicationHistory([
    { status: "applied", at: now },
    { status: "dismissed", at: now },
  ]);
}

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("with three jobs applied to, one applied to twice and one dismissed, it shows 4 of 10 sent with the first four segments in Pacific Blue and no Nothing to chart yet card @smoke", async ({
    page,
  }) => {
    seedFourApplicationsAndOneDismissed();
    await startSignedIn(page);
    await page.goto("/analytics");

    await expect(page.getByText("4 of 10 applications sent")).toBeVisible();
    await expect(meter(page)).toHaveAttribute("aria-valuenow", "4");
    await expect(meter(page)).toHaveAttribute(
      "aria-valuetext",
      "4 of 10 applications sent",
    );
    const segments = meter(page).locator(":scope > div");
    await expect(segments).toHaveCount(10);
    for (let index = 0; index < 4; index += 1) {
      await expect(segments.nth(index)).toHaveCSS(
        "background-color",
        PACIFIC_BLUE,
      );
    }
    await expect(segments.nth(4)).not.toHaveCSS(
      "background-color",
      PACIFIC_BLUE,
    );
    await expect(page.getByText("6 more by")).toBeVisible();
    await expect(nothingToChart(page)).toHaveCount(0);
  });
});

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the header's menu lists Analytics above Profile and Settings, and following it opens /analytics with its Overview current", async ({
    page,
  }) => {
    await startSignedIn(page);

    await menuButton(page, "Search").click();
    await expect(pagesMenu(page).getByRole("link")).toHaveText(LISTED_PAGES);
    await pagesMenu(page).getByRole("link", { name: "Analytics" }).click();

    await page.waitForURL((url) => url.pathname === "/analytics");
    await expect(menuButton(page, "Analytics")).toBeVisible();
    await menuButton(page, "Analytics").click();
    await expect(currentEntries(page)).toHaveText("Overview");
    await page.keyboard.press("Escape");
  });
});

test("a new browser with no cookie that opens /analytics ends on /signin @smoke", async ({
  page,
  browser,
}) => {
  await startSignedIn(page);
  const freshContext = await browser.newContext();
  const freshPage = await freshContext.newPage();
  await freshPage.goto("/analytics");
  expect(pathOf(freshPage)).toBe("/signin");
  await freshContext.close();
});

test("with no saved job, the page shows 0 of 10 sent, an empty meter, 10 more by, and the Nothing to chart yet card", async ({
  page,
}) => {
  await startSignedIn(page);
  await page.goto("/analytics");

  await expect(page.getByText("0 of 10 applications sent")).toBeVisible();
  await expect(meter(page)).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByText("10 more by")).toBeVisible();
  await expect(nothingToChart(page)).toBeVisible();
  await expect(
    page.getByText(
      "The graph and the rates start with your first application.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("article", { name: "What came of what I sent?" }),
  ).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Range" })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Is applying turning into interviews?" }),
  ).toHaveCount(0);
});
