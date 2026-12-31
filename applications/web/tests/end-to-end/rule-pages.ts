// What the tests of the two Settings pages of rules share.
import { expect, type Locator, type Page } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { test } from "./database-state.ts";
import {
  chooseEntry,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  menuButton,
  PHONE,
  pressFromOrigin,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

// Each row as it reads on screen.
export async function expectRows(card: Locator, rows: string[]): Promise<void> {
  await expect(card.getByRole("listitem")).toHaveText(
    rows.map((row) => `${row} Remove`),
    { useInnerText: true },
  );
}

// How a page is opened from the list of Settings pages, at each width.
export function openingsOf(name: string) {
  return [
    {
      viewport: LAPTOP,
      open: (page: Page) =>
        sidebar(page).getByRole("link", { name, exact: true }).click(),
    },
    {
      viewport: PHONE,
      open: async (page: Page) => {
        await chooseEntry(page, name);
        await expect(menuButton(page, name)).toBeVisible();
      },
    },
  ];
}

type RulePage = {
  readonly name: string;
  readonly address: string;
  // One row, which Remove would take.
  readonly seed: () => void;
  readonly countRows: () => number;
  readonly add: (page: Page) => Promise<void>;
  readonly remove: (page: Page) => Promise<void>;
};

// The page and its two actions are behind sign-in.
export function testsWithNoSession(rulePage: RulePage): void {
  const { name, address, seed, countRows } = rulePage;
  test.describe(`${name} with no session`, () => {
    test("ends on /signin @smoke", async ({ page, browser }) => {
      await startSignedIn(page);
      const freshContext = await browser.newContext();
      const freshPage = await freshContext.newPage();

      await freshPage.goto(address);

      expect(pathOf(freshPage)).toBe("/signin");
      await freshContext.close();
    });

    const presses = [
      ["Add", rulePage.add],
      ["Remove", rulePage.remove],
    ] as const;

    for (const [button, press] of presses) {
      test(`${button} changes nothing without a session, or from another site @smoke`, async ({
        page,
      }) => {
        seed();
        await startSignedIn(page);

        for (const [, origin] of OUTSIDE_REQUESTS) {
          await page.goto(address);
          await pressFromOrigin(page, origin, () => press(page));
          expect(countRows()).toBe(1);
        }

        await page.goto(address);
        await forgetSession(page);
        await press(page);

        await expectSignInScreen(page);
        expect(countRows()).toBe(1);
      });
    }
  });
}
