import { OVER_BUDGET_SKIP_MESSAGE } from "@job-finder/database/listing-errors";
import { closeSilentApplications } from "@job-finder/database/silent-applications";
import { markListingMissing } from "@job-finder/database/listing-queries";
import { type Locator, type Page, expect } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedCompanyAgency,
  seedPostings,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedReadJob, seedScore } from "./read-job-state.ts";
import { seedMovedJob } from "./job-page-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectSectionEntry,
  expectShownList,
  LAPTOP,
  pageControls,
  PHONE,
  sortSelect,
  startSignedIn,
} from "./screen-actions.ts";
import {
  filtersButton,
  filtersMenu,
  listLink,
  listRowName,
  openFilters,
  pickList,
} from "./filter-screen.ts";

const PAGE_SIZE = 20;
const CARD_GAP = 8;
const SAME_LINE_TOLERANCE = 2;
const EDGE_TOLERANCE = 1;
const NAME_INSET = 2;
const LONG_WORD_LENGTH = 80;
const APPLIED_DAYS_AGO = 6;
const SILENT_DAYS = 31;

function newCurrent(page: Page) {
  return page.locator('a[aria-current="page"]:visible', { hasText: "Search" });
}

function titlesOf(page: Page) {
  return cards(page).getByRole("heading", { level: 2 });
}

// Two matches, one unverified job and one low score.
async function startWithAllThreeLists(page: Page): Promise<void> {
  seedProfileVersion();
  const [newer, older, low] = seedPostings([
    posting({ key: "newer", title: "Newer Match", firstSeenAt: minutesAgo(5) }),
    posting({
      key: "older",
      title: "Older Match",
      firstSeenAt: minutesAgo(15),
    }),
    posting({ key: "low", title: "Low Job", firstSeenAt: minutesAgo(25) }),
  ]);
  seedScore(newer.id, 80);
  seedScore(older.id, 70);
  seedScore(low.id, 50);
  seedPostings(
    [
      posting({
        key: "unread",
        title: "Unread Job",
        firstSeenAt: minutesAgo(35),
      }),
    ],
    "missing",
  );
  await startSignedIn(page);
}

// The name, the order and the icon are on one line, in that order, and the name
// starts 2px in from the cards' left edge.
async function expectListRow(
  page: Page,
  rowText: string,
  order: Locator,
): Promise<void> {
  const name = await boxOf(listRowName(page, rowText));
  const hint = await boxOf(order);
  const icon = await boxOf(filtersButton(page));
  const card = await boxOf(cards(page).first());
  expect(name.x + name.width).toBeLessThanOrEqual(hint.x);
  expect(hint.x + hint.width).toBeLessThanOrEqual(icon.x);
  for (const box of [name, icon]) {
    expect(
      Math.abs(hint.y + hint.height / 2 - (box.y + box.height / 2)),
    ).toBeLessThanOrEqual(SAME_LINE_TOLERANCE);
  }
  expect(Math.abs(name.x - (card.x + NAME_INSET))).toBeLessThanOrEqual(
    EDGE_TOLERANCE,
  );
}

// The name is at the left and the icon at the right, over the words "Nothing
// here yet.".
async function expectEmptyRow(
  page: Page,
  rowText: string,
  leftEdge?: number,
): Promise<void> {
  const name = await boxOf(listRowName(page, rowText));
  const icon = await boxOf(filtersButton(page));
  const text = await boxOf(
    page.getByText("Nothing here yet.", { exact: true }),
  );
  expect(text.y).toBeGreaterThanOrEqual(name.y + name.height);
  const main = await boxOf(page.getByRole("main"));
  expect(name.x).toBeLessThan(main.x + main.width / 2);
  expect(icon.x).toBeGreaterThan(main.x + main.width / 2);
  if (leftEdge !== undefined) {
    expect(Math.abs(name.x - (leftEdge + NAME_INSET))).toBeLessThanOrEqual(
      EDGE_TOLERANCE,
    );
  }
}

// A reload keeps the list the address names, in the row and checked in the
// menu.
async function expectReloadKeepsList(
  page: Page,
  optionText: string,
  title: string,
): Promise<void> {
  await page.reload();

  await expectShownList(page, optionText);
  await expect(titlesOf(page)).toHaveText([title]);
  await openFilters(page);
  await expect(listLink(page, optionText)).toHaveAttribute(
    "aria-current",
    "page",
  );
}

test.describe("Search at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(async ({ page }) => {
    await startWithAllThreeLists(page);
  });

  test("has the row Matches 2, a menu with three counted lists and Matches checked, and the sort beside the icon, and opens Unverified and Low scores by their addresses and after a reload", async ({
    page,
  }) => {
    await expectShownList(page, "Matches 2");
    await expect(filtersMenu(page)).toBeHidden();
    await openFilters(page);
    await expect(filtersMenu(page).getByRole("link")).toHaveText([
      "Matches 2",
      "Unverified 1",
      "Low scores 1",
    ]);
    await expect(listLink(page, "Matches 2")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(listLink(page, "Unverified 1")).not.toHaveAttribute(
      "aria-current",
      /./,
    );
    await expect(sortSelect(page).getByRole("option")).toHaveText([
      "Sort by date",
      "Sort by score",
    ]);
    await expect(page.getByText("Show", { exact: true })).toHaveCount(0);
    await expect(titlesOf(page)).toHaveText(["Newer Match", "Older Match"]);
    await expectListRow(page, "Matches 2", sortSelect(page));

    await page.goto("/?view=unverified");
    await expectShownList(page, "Unverified 1");
    await expect(titlesOf(page)).toHaveText(["Unread Job"]);
    await expectListRow(
      page,
      "Unverified 1",
      page.getByText("Newest first", { exact: true }),
    );
    await expect(sortSelect(page)).toHaveCount(0);
    await expectReloadKeepsList(page, "Unverified 1", "Unread Job");

    await page.goto("/?view=low");
    await expectShownList(page, "Low scores 1");
    await expect(titlesOf(page)).toHaveText(["Low Job"]);
    await expectListRow(page, "Low scores 1", sortSelect(page));
    await expectReloadKeepsList(page, "Low scores 1", "Low Job");
  });

  test("starts the first card 8 px under the row on every list, with no week label between them", async ({
    page,
  }) => {
    for (const view of ["new", "unverified", "low"]) {
      await page.goto(`/?view=${view}`);
      await expect(page.getByText(/^Week of /)).toHaveCount(0);
      const icon = await boxOf(filtersButton(page));
      const card = await boxOf(cards(page).first());

      expect(
        Math.abs(card.y - (icon.y + icon.height) - CARD_GAP),
      ).toBeLessThanOrEqual(1);
    }
  });

  test("picking Unverified or Low scores opens that list at once, shuts the menu, keeps the focus on the icon and keeps Search current, and Save on Low scores moves the job to Saved @smoke", async ({
    page,
  }) => {
    await pickList(page, "Unverified 1");

    await page.waitForURL((url) => url.search === "?view=unverified");
    await expect(titlesOf(page)).toHaveText(["Unread Job"]);
    await expectShownList(page, "Unverified 1");
    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toBeFocused();
    await expect(newCurrent(page)).toHaveText("Search 2");

    await pickList(page, "Low scores 1");

    await page.waitForURL((url) => url.search === "?view=low");
    await expect(titlesOf(page)).toHaveText(["Low Job"]);
    await expectShownList(page, "Low scores 1");
    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toBeFocused();
    await expect(newCurrent(page)).toHaveText("Search 2");

    await cards(page)
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expectShownList(page, "Low scores 0");
    await expectSectionEntry(page, "Saved 1");
  });

  test("Back returns to the list before, and the row shows it", async ({
    page,
  }) => {
    await pickList(page, "Unverified 1");
    await page.waitForURL((url) => url.search === "?view=unverified");
    await pickList(page, "Low scores 1");
    await page.waitForURL((url) => url.search === "?view=low");

    await page.goBack();

    await page.waitForURL((url) => url.search === "?view=unverified");
    await expectShownList(page, "Unverified 1");
    await expect(titlesOf(page)).toHaveText(["Unread Job"]);

    await page.goBack();

    await expectShownList(page, "Matches 2");
    await expect(titlesOf(page)).toHaveText(["Newer Match", "Older Match"]);
  });

  // A page load in between makes the browser load an earlier entry as a new
  // document.
  for (const [address, pickedText, shownText] of [
    ["/", "Unverified 1", "Matches 2"],
    ["/?view=unverified", "Low scores 1", "Unverified 1"],
    ["/?view=low", "Matches 2", "Low scores 1"],
  ] as const) {
    test(`going back to ${address} through a full page load shows its own list`, async ({
      page,
    }) => {
      await page.goto(address);
      await pickList(page, pickedText);
      await page.waitForURL(
        (url) => url.search !== new URL(address, page.url()).search,
      );
      await page.goto("/settings");

      await page.evaluate(() => {
        history.go(-2);
      });

      await page.waitForURL(
        (url) =>
          url.pathname === "/" && url.search === new URL(address, url).search,
      );
      await expectShownList(page, shownText);
      await pickList(page, pickedText);
      await expectShownList(page, pickedText);
    });
  }

  test("going back after a pick that loaded the page in full shows the list of the address", async ({
    page,
  }) => {
    await page.route(/_rsc/, (route) => route.abort());
    await pickList(page, "Unverified 1");
    await page.waitForURL((url) => url.search === "?view=unverified");
    await expect(titlesOf(page)).toHaveText(["Unread Job"]);
    await page.unroute(/_rsc/);

    await page.goBack();

    await expectShownList(page, "Matches 2");
    await expect(titlesOf(page)).toHaveText(["Newer Match", "Older Match"]);
  });

  test("with 21 jobs in Unverified shows two pages, 20 and then 1, and with the second page open, picking Matches ends on the plain Search address", async ({
    page,
  }) => {
    seedPostings(
      Array.from({ length: PAGE_SIZE }, (_, index) =>
        posting({
          key: `unread-${String(index)}`,
          title: `Unread ${String(index)}`,
          firstSeenAt: minutesAgo(index + 40),
        }),
      ),
      "missing",
    );
    await page.goto("/?view=unverified");
    await expectShownList(page, "Unverified 21");
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expect(pageControls(page)).toContainText("Page 1 of 2");

    await pageControls(page).getByRole("link", { name: "Next" }).click();

    await expect(cards(page)).toHaveCount(1);
    await expect(pageControls(page)).toContainText("Page 2 of 2");
    await expect(
      page.getByRole("heading", { level: 2, name: "Unread 19" }),
    ).toBeVisible();
    await expectShownList(page, "Unverified 21");

    await pickList(page, "Matches 2");

    await page.waitForURL((url) => url.search === "?view=new");
    await expect(titlesOf(page)).toHaveText(["Newer Match", "Older Match"]);
  });
});

test.describe("an empty list at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("keeps the name at the left and the icon at the right, leaves out Newest first and says Nothing here yet. under them", async ({
    page,
  }) => {
    seedPostings([posting({ key: "match", title: "A Match" })]);
    await startSignedIn(page);
    const card = await boxOf(cards(page).first());

    await page.goto("/?view=unverified");

    await expectShownList(page, "Unverified 0");
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(page.getByText("Newest first")).toHaveCount(0);
    await expect(sortSelect(page)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(0);
    await expectEmptyRow(page, "Unverified 0", card.x);
  });

  test("with no job at all shows No postings yet and no row or sort on Search, and the row with Nothing here yet. on Unverified and Low scores", async ({
    page,
  }) => {
    await startSignedIn(page);

    await expect(page.getByText("No postings yet")).toBeVisible();
    await expect(sortSelect(page)).toHaveCount(0);
    await expect(filtersButton(page)).toHaveCount(0);

    for (const [address, optionText] of [
      ["/?view=unverified", "Unverified 0"],
      ["/?view=low", "Low scores 0"],
    ] as const) {
      await page.goto(address);

      await expect(page.getByText("No postings yet")).toHaveCount(0);
      await expectShownList(page, optionText);
      await expect(page.getByText("Nothing here yet.")).toBeVisible();
      await expect(page.getByText("Newest first")).toHaveCount(0);
      await expect(sortSelect(page)).toHaveCount(0);
      await expectEmptyRow(page, optionText);
    }
  });
});

async function expectListFits(page: Page, width: number): Promise<void> {
  await expect(cards(page)).not.toHaveCount(0);
  await expect(
    page.getByText(/Application error|Internal Server Error/),
  ).toHaveCount(0);
  await expectNoSidewaysScroll(page, width);
}

// Every list of Jobs with something long or awkward on it. The 390 px run is in
// the smoke tier.
for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the Jobs screen at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`has no sideways scroll or error on any list, with the filter menu shut or open${viewport.width === PHONE.width ? " @smoke" : ""}`, async ({
      page,
    }) => {
      const longWord = "W".repeat(LONG_WORD_LENGTH);
      const longCompany = "C".repeat(LONG_WORD_LENGTH);
      const agency = seedReadJob({
        key: "long",
        title: longWord,
        company: longCompany,
      });
      seedCompanyAgency(agency.id, true);
      seedMovedJob(
        {
          key: "copperline maps inc|ui engineer",
          title: "UI Engineer",
          company: "Copperline Maps, Inc.",
        },
        [["applied", APPLIED_DAYS_AGO]],
      );
      seedReadJob({
        key: "copperline maps inc|map data",
        title: "Senior Engineer, Map Data",
        company: "Copperline Maps, Inc.",
      });
      seedReadJob({ key: "low", title: "Low Job", worthApplying: 40 });
      const [skipped] = seedPostings(
        [posting({ key: "over-budget", title: "Over Budget" })],
        "waiting",
      );
      withDatabase((database) => {
        markListingMissing(database, skipped.id, OVER_BUDGET_SKIP_MESSAGE);
      });
      seedReadJob({ key: "saved", title: "Saved Job", isSaved: true });
      seedMovedJob(
        { key: "silent", title: "Silent Job", company: "Harborlight" },
        [["applied", SILENT_DAYS]],
      );
      withDatabase((database) => {
        closeSilentApplications(database, new Date());
      });
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await startSignedIn(page);

      for (const address of ["/", "/?view=unverified", "/?view=low"]) {
        await page.goto(address);
        await expectListFits(page, viewport.width);
        await openFilters(page);
        await expectNoSidewaysScroll(page, viewport.width);
      }
      for (const address of ["/?view=saved", "/?view=closed"]) {
        await page.goto(address);
        await expectListFits(page, viewport.width);
      }
      expect(errors).toEqual([]);
    });
  });
}
