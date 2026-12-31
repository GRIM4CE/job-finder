import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  seedAgencyJobsInOtherLists,
  seedEmployerJobsInOtherLists,
  seedHidingAgencies,
  seedOnlyAgencyMatches,
  seedThreeMatches,
} from "./agency-lists.ts";
import { seedConnectedGmail } from "./mail-state.ts";
import {
  boxOf,
  cards,
  LAPTOP,
  sortSelect,
  startSignedIn,
} from "./screen-actions.ts";
import {
  filtersButton,
  filtersMenu,
  hideAgenciesSwitch,
  hideContractsSwitch,
  listLink,
  listRowName,
  openFilters,
  pickList,
} from "./filter-screen.ts";

const TOLERANCE = 1;
const CONTROL = "rgb(32, 38, 43)";
const MUTED = "rgb(74, 83, 92)";
const ROW_HEIGHT = 32;
const ROW_GAP = 8;
const ICON_INSET = 6;
const SORT_GAP = 14;
const PIN_SIZE = 17;
const MENU_WIDTH = 216;
const MENU_HEIGHT = 205;
const MENU_OFFSET = 6;
const MENU_PADDING = 16;
const LINE_HEIGHT = 36;
const CHECK_COLUMN = 24;
const DIVIDER_TOP = 120;
const SWITCH_WIDTH = 32;
const SWITCH_HEIGHT = 20;
const MAIL_TEXT_STEP = 24;
const NAME_INSET = 2;
const COUNT_EXTRA_GAP = "3px";
const SWITCH_LABEL_INSET = 2;

function near(actual: number, expected: number, message?: string): void {
  expect(Math.abs(actual - expected), message).toBeLessThanOrEqual(TOLERANCE);
}

async function expectStyle(
  locator: Locator,
  size: string,
  weight: string,
  color: string,
): Promise<void> {
  await expect(locator).toHaveCSS("font-size", size);
  await expect(locator).toHaveCSS("font-weight", weight);
  await expect(locator).toHaveCSS("color", color);
}

async function startWithThreeMatches(page: Page): Promise<void> {
  seedThreeMatches();
  seedHidingAgencies(true);
  await startSignedIn(page);
}

test.describe("the row and the menu at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("has the row, the sort control and the icon as drawn, no box on the icon even under the pointer, and the pin as drawn on the icon's top right corner, and none with the switch off", async ({
    page,
  }) => {
    await startWithThreeMatches(page);
    const name = listRowName(page, "Matches 2");
    const card = await boxOf(cards(page).first());
    const icon = await boxOf(filtersButton(page));
    const sort = await boxOf(sortSelect(page));

    near(icon.width, ROW_HEIGHT);
    near(icon.height, ROW_HEIGHT);
    near(card.y, icon.y + icon.height + ROW_GAP);
    near(icon.x + icon.width, card.x + card.width - ICON_INSET);
    near(icon.x - (sort.x + sort.width), SORT_GAP);
    near(sort.y + sort.height / 2, icon.y + icon.height / 2);
    await expectStyle(name, "15px", "600", CONTROL);
    await expectStyle(name.locator("span"), "15px", "400", MUTED);
    near((await boxOf(name)).x, card.x + NAME_INSET);
    await expect(name.locator("span")).toHaveCSS(
      "margin-left",
      COUNT_EXTRA_GAP,
    );
    await expect(name).toHaveText("Matches 2");
    await expect(sortSelect(page)).toHaveCSS("border-top-width", "0px");
    await expect(sortSelect(page)).toHaveCSS("font-size", "14px");
    await expect(sortSelect(page)).toHaveCSS("font-weight", "500");

    await filtersButton(page).hover();

    await expect(filtersButton(page)).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(filtersButton(page)).toHaveCSS("border-top-width", "0px");
    const pin = filtersButton(page).locator("span");

    const pinBox = await boxOf(pin);

    near(pinBox.width, PIN_SIZE);
    near(pinBox.height, PIN_SIZE);
    near(pinBox.x + pinBox.width, card.x + card.width);
    near(pinBox.y, icon.y - 3);
    await expect(pin).toHaveText("1");
    await expect(pin).toHaveCSS("background-color", CONTROL);
    await expect(pin).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(pin).toHaveCSS("font-size", "11px");
    await expect(pin).toHaveCSS("font-weight", "700");
    seedHidingAgencies(false);
    await page.reload();
    await expect(filtersButton(page).locator("span")).toHaveCount(0);
  });

  test("has the menu as drawn, with its text as drawn and the switch as drawn on and off", async ({
    page,
  }) => {
    seedEmployerJobsInOtherLists();
    await startWithThreeMatches(page);
    const card = await boxOf(cards(page).first());
    const icon = await boxOf(filtersButton(page));
    await openFilters(page);
    const menu = await boxOf(filtersMenu(page));

    near(menu.width, MENU_WIDTH);
    near(menu.height, MENU_HEIGHT);
    near(menu.x + menu.width, card.x + card.width);
    near(menu.y, icon.y + icon.height + MENU_OFFSET);
    await expect(filtersMenu(page)).toHaveCSS("border-top-left-radius", "10px");
    await expect(filtersMenu(page)).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await expect(filtersMenu(page)).not.toHaveCSS("box-shadow", "none");
    for (const [position, text] of [
      "Matches 2",
      "Unverified 1",
      "Low scores 1",
    ].entries()) {
      const link = await boxOf(listLink(page, text));
      near(link.height, LINE_HEIGHT);
      near(link.y, menu.y + MENU_OFFSET + position * LINE_HEIGHT);
      near(link.x, menu.x);
      near(link.width, MENU_WIDTH);
    }
    const name = await boxOf(
      listLink(page, "Unverified 1").getByText("Unverified", { exact: true }),
    );
    near(name.x, menu.x + MENU_PADDING + CHECK_COLUMN);
    const count = await boxOf(
      listLink(page, "Unverified 1").getByText("1", { exact: true }),
    );
    near(count.x + count.width, menu.x + menu.width - MENU_PADDING);
    const divider = await boxOf(filtersMenu(page).getByRole("separator"));
    near(divider.y - menu.y, DIVIDER_TOP);
    near(divider.x, menu.x + MENU_PADDING);
    near(divider.width, MENU_WIDTH - 2 * MENU_PADDING);
    const line = await boxOf(hideAgenciesSwitch(page).locator(".."));
    near(line.height, LINE_HEIGHT);
    near(line.x + line.width, menu.x + menu.width);
    const under = await boxOf(hideContractsSwitch(page).locator(".."));
    near(under.y, line.y + LINE_HEIGHT);
    near(under.height, LINE_HEIGHT);
    near(under.x, line.x);
    near(under.width, line.width);
    const track = await boxOf(hideAgenciesSwitch(page));
    near(track.width, SWITCH_WIDTH);
    near(track.height, SWITCH_HEIGHT);
    near(track.x + track.width, menu.x + menu.width - MENU_PADDING);
    const label = await boxOf(
      filtersMenu(page).getByText("Hide agencies", { exact: true }),
    );
    near(label.x, menu.x + MENU_PADDING + SWITCH_LABEL_INSET);

    await expectStyle(listLink(page, "Matches 2"), "14px", "600", CONTROL);
    await expectStyle(listLink(page, "Unverified 1"), "14px", "400", CONTROL);
    for (const [linkName, countText] of [
      ["Matches 2", "2"],
      ["Unverified 1", "1"],
    ]) {
      await expectStyle(
        listLink(page, linkName).getByText(countText, { exact: true }),
        "14px",
        "400",
        MUTED,
      );
    }
    await expectStyle(
      filtersMenu(page).getByText("Hide agencies", { exact: true }),
      "14px",
      "400",
      CONTROL,
    );
    await expect(hideAgenciesSwitch(page)).toHaveCSS(
      "background-color",
      CONTROL,
    );
    seedHidingAgencies(false);
    await page.reload();
    await openFilters(page);
    await expect(hideAgenciesSwitch(page)).toHaveCSS("background-color", MUTED);
  });

  test("keeps the row where it is when the switch is flipped and when the last card goes", async ({
    page,
  }) => {
    seedOnlyAgencyMatches();
    await startSignedIn(page);
    const before = await boxOf(filtersButton(page));
    const card = await boxOf(cards(page).first());
    near(card.y, before.y + before.height + ROW_GAP);

    await openFilters(page);
    await hideAgenciesSwitch(page).click();
    await expect(cards(page)).toHaveCount(0);

    const after = await boxOf(filtersButton(page));
    near(after.y, before.y);
    near(after.x, before.x);
    near(after.height, before.height);
    await expect(sortSelect(page)).toHaveCount(0);
    await expect(listRowName(page, "Matches 0")).toBeVisible();
  });

  test("puts the two lines under No new jobs one line apart, in the muted color", async ({
    page,
  }) => {
    seedOnlyAgencyMatches();
    seedHidingAgencies(true);
    seedConnectedGmail();
    await startSignedIn(page);
    const heading = page.getByRole("heading", { name: "No new jobs" });
    const hidden = page.getByText("Jobs from agencies are hidden.");
    const mail = page.getByText("Mail has not been checked yet.");

    await expect(heading).toBeVisible();
    const mailBox = await boxOf(mail);
    const hiddenBox = await boxOf(hidden);

    near(hiddenBox.y - mailBox.y, MAIL_TEXT_STEP);
    await expectStyle(hidden, "16px", "400", MUTED);
    await expect(hidden).toHaveCSS("text-align", "center");
  });

  test("lies over the cards and their buttons, so a tap on its empty part does not reach them", async ({
    page,
  }) => {
    seedThreeMatches();
    await startSignedIn(page);
    await openFilters(page);
    const cardCount = await cards(page).count();
    const url = page.url();
    // A point on the menu that has a button or a link of a card under it.
    const spot = await page.evaluate(() => {
      const menu = document.querySelector<HTMLElement>("#search-filters");
      if (menu === null) {
        return undefined;
      }
      const menuBox = menu.getBoundingClientRect();
      const underneath = Array.from(
        document.querySelectorAll<HTMLElement>("main li button, main li a"),
      ).filter((element) => !menu.contains(element));
      for (const element of underneath) {
        const box = element.getBoundingClientRect();
        for (let y = menuBox.top + 1; y < menuBox.bottom; y += 1) {
          for (let x = box.left + 1; x < box.right; x += 2) {
            const top = document.elementFromPoint(x, y);
            menu.style.pointerEvents = "none";
            const under = document.elementFromPoint(x, y);
            menu.style.pointerEvents = "";
            if (
              top !== null &&
              menu.contains(top) &&
              top.closest("a, label, input") === null &&
              under !== null &&
              element.contains(under)
            ) {
              return { x, y };
            }
          }
        }
      }
      return undefined;
    });

    expect(spot).toBeDefined();
    await page.mouse.click(spot?.x ?? 0, spot?.y ?? 0);

    await expect(filtersMenu(page)).toBeVisible();
    await expect(cards(page)).toHaveCount(cardCount);
    expect(page.url()).toBe(url);
  });

  test("leaves the focus on the icon after a pick from an empty Matches", async ({
    page,
  }) => {
    seedOnlyAgencyMatches();
    seedAgencyJobsInOtherLists();
    seedHidingAgencies(true);
    await startSignedIn(page);
    await expect(page.getByText("No new jobs")).toBeVisible();

    await pickList(page, "Unverified 0");

    await page.waitForURL((url) => url.search === "?view=unverified");
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(filtersMenu(page)).toBeHidden();
    await expect(filtersButton(page)).toBeFocused();
  });
});
