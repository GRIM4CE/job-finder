import { expect } from "@playwright/test";
import { posting, seedPostings, test } from "./database-state.ts";
import { countJobs } from "./job-counts.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  cards,
  expectSignInScreen,
  expectTitles,
  forgetSession,
  LAPTOP,
  pressFromOrigin,
  saveCard,
  sidebar,
  startWithThreePostings,
  expectShownList,
  slowDownSaves,
  expectSectionEntry,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

test.use({ viewport: LAPTOP });

test.beforeEach(async ({ page }) => {
  await startWithThreePostings(page);
});

test("pressing Save on the first card ends on Search with two cards, Search 2 and Saved 1, with the sidebar updated without a reload and no notice or Undo, and Settings lists Search 2, Saved 1, Analytics, Profile, Settings, General, Bank pull, Technology pairs and Term swaps with only General current @smoke", async ({
  page,
}) => {
  await saveCard(page);

  await expectTitles(page, ["Middle", "Oldest"]);
  await expect(sidebar(page).getByRole("link")).toHaveText([
    "Search 2",
    "Saved 1",
    ...PAGE_LINKS,
  ]);
  await expect(page.getByRole("status")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
  expect(new URL(page.url()).search).toBe("");

  await sidebar(page).getByRole("link", { name: "Settings" }).click();
  await page.waitForURL((url) => url.pathname === "/settings");

  await expect(sidebar(page).getByRole("link")).toHaveCount(9);
  await expect(
    sidebar(page).getByRole("link", { name: "Saved 1" }),
  ).toBeVisible();
  await expect(sidebar(page).locator('[aria-current="page"]')).toHaveText(
    "General",
  );
});

test("with the focus from the Tab key, Dismiss has one ring 3px wide on its edge, and Save, the next stop, has a white line inside its fill and a clear outline", async ({
  page,
}) => {
  const card = cards(page).first();
  const dismiss = card.getByRole("button", { name: "Dismiss", exact: true });
  const save = card.getByRole("button", { name: "Save", exact: true });
  // The link before Dismiss in the card's foot.
  await card.getByRole("link", { name: "Posting link" }).focus();

  await page.keyboard.press("Tab");

  await expect(dismiss).toBeFocused();
  await expect(dismiss).toHaveCSS("outline-style", "solid");
  await expect(dismiss).toHaveCSS("outline-width", "3px");
  await expect(dismiss).toHaveCSS("outline-offset", "-1px");

  await page.keyboard.press("Tab");

  await expect(save).toBeFocused();
  await expect(save).toHaveCSS(
    "box-shadow",
    "rgb(32, 38, 43) 0px 0px 0px 2px inset, rgb(255, 255, 255) 0px 0px 0px 4px inset",
  );
  await expect(save).toHaveCSS("outline-style", "solid");
  await expect(save).toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
});

test.describe("the save action", () => {
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`saves nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, () =>
        cards(page)
          .first()
          .getByRole("button", { name: "Save", exact: true })
          .click(),
      );

      expect(answered).toBe(status);
      await page.goto("/");
      await expectShownList(page, "Matches 3");
      await expect(sidebar(page).getByRole("link")).toHaveText([
        "Search 3",
        ...PAGE_LINKS,
      ]);
    });
  }

  test("without a session saves nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const save = cards(page)
      .first()
      .getByRole("button", { name: "Save", exact: true });
    await expect(save).toBeVisible();
    await forgetSession(page);

    await save.click();

    await expectSignInScreen(page);
    expect(countJobs()).toMatchObject({ new: 3, saved: 0 });
  });
});

test.describe("the card that is saved", () => {
  test("fades and collapses, and the card below slides up into its place, before the save ends", async ({
    page,
  }) => {
    await slowDownSaves(page);
    const firstBox = await cards(page).first().boundingBox();
    const secondCard = cards(page).nth(1);

    await cards(page)
      .first()
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expect(cards(page).first()).toHaveCSS("opacity", "0");
    await expect
      .poll(async () => (await secondCard.boundingBox())?.y)
      .toBeLessThanOrEqual((firstBox?.y ?? 0) + 1);
    await expect(cards(page)).toHaveCount(3);
    await expectTitles(page, ["Middle", "Oldest"]);
    await expectSectionEntry(page, "Saved 1");
  });

  test.describe("with reduced motion on", () => {
    test.use({ reducedMotion: "reduce" });

    test("leaves at once, before the save ends", async ({ page }) => {
      await slowDownSaves(page);

      await cards(page)
        .first()
        .getByRole("button", { name: "Save", exact: true })
        .click();

      await expect(page.getByText("Newest", { exact: true })).toBeHidden();
      await expectSectionEntry(page, "Search 3");
      await expectTitles(page, ["Middle", "Oldest"]);
      await expectSectionEntry(page, "Saved 1");
    });
  });
});

test.describe(`a change made while Jobs is open, at ${LAPTOP.width} px wide`, () => {
  test("shows its count in the sidebar on Settings without a reload", async ({
    page,
  }) => {
    await expect(
      sidebar(page).getByRole("link", { name: "Search 3" }),
    ).toBeVisible();
    seedPostings([posting({ key: "fourth", title: "Fourth" })]);

    await sidebar(page).getByRole("link", { name: "Settings" }).click();
    await page.waitForURL((url) => url.pathname === "/settings");

    await expect(
      sidebar(page).getByRole("link", { name: "Search 4" }),
    ).toBeVisible();
  });
});
