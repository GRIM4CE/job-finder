import { expect } from "@playwright/test";
import {
  posting,
  seedCompanyAgency,
  seedPostings,
  test,
} from "./database-state.ts";
import {
  COMPANY,
  COMPANY_LINE,
  headerCard,
  openJob,
  seedFullJob,
  SUMMARY,
  TITLE,
} from "./job-page-screen.ts";
import {
  allowClipboard,
  clipboardText,
  companyLine,
  copyCompany,
  copyTitle,
  COPIED,
  COULD_NOT_COPY,
  countAnnouncements,
  expectShown,
  headingOf,
  liveRegion,
  refuseClipboard,
  startOnMatches,
  titleText,
} from "./clipboard-screen.ts";
import { cardOf } from "./score-screen.ts";
import { boxOf, LAPTOP, PHONE, startSignedIn } from "./screen-actions.ts";

const CHIP_COLOR = "rgb(237, 228, 215)";
const RESULT_MILLISECONDS = 1500;
const AGENCY_LINE = `${COMPANY} (agency), Remote, United States`;
const LONG_TITLE = `Principal${"Supercalifragilistic".repeat(4)} Engineer, Platform and Developer Experience`;
const MANY_WORDS = Array.from({ length: 24 }, () => "Infrastructure").join(" ");
const WIDTHS = Array.from({ length: 50 }, (_, step) => 820 + step * 9);
const NARROW_WIDTHS = Array.from({ length: 120 }, (_, step) => 340 + step);
const FULL_LINE_PIXELS = 2;
const NEAR_FULL_PIXELS = 100;

test.describe(`the copy buttons at ${String(LAPTOP.width)} px wide`, () => {
  test.use({
    viewport: LAPTOP,
    permissions: ["clipboard-read", "clipboard-write"],
  });

  test("hovering the title shows Copy title, which copies exactly the title, says Copied and does not open the page @smoke", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    await expectShown(copyTitle(card), false);
    await expect(copyTitle(card)).toHaveAttribute("title", "Copy title");

    await titleText(card).hover();
    await expectShown(copyTitle(card), true);
    await copyTitle(card).click();

    await expect(liveRegion(headingOf(card))).toHaveText(COPIED);
    expect(await clipboardText(page)).toBe(TITLE);
    await expect(page).toHaveURL("/");
    await expect(headingOf(card)).toHaveAccessibleName(TITLE);
  });

  test("hovering the company line shows Copy company name, which copies the name alone of an agency, and not the industry, location or mark @smoke", async ({
    page,
  }) => {
    const { job, card } = await startOnMatches(page);
    seedCompanyAgency(job.id, true);
    await page.reload();
    await expect(card.getByText(AGENCY_LINE, { exact: true })).toBeVisible();

    await card.getByText(AGENCY_LINE, { exact: true }).hover();
    await expectShown(copyCompany(card), true);
    await copyCompany(card).click();

    await expect(liveRegion(companyLine(card))).toHaveText(COPIED);
    expect(await clipboardText(page)).toBe(COMPANY);
    await expect(page).toHaveURL("/");
  });

  test("shows no more than the pointer is on: the location shows the company's button, a blank part shows none, and nothing moves", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    const parts = [
      headingOf(card),
      companyLine(card),
      card.getByText(SUMMARY),
      card,
    ];
    const before = await Promise.all(parts.map(boxOf));

    await titleText(card).hover();
    await expectShown(copyTitle(card), true);
    await expectShown(copyCompany(card), false);
    expect(await Promise.all(parts.map(boxOf))).toEqual(before);

    const line = await boxOf(card.getByText(COMPANY_LINE, { exact: true }));
    await page.mouse.move(line.x + line.width - 6, line.y + line.height / 2);
    await expectShown(copyCompany(card), true);
    await expectShown(copyTitle(card), false);
    expect(await Promise.all(parts.map(boxOf))).toEqual(before);

    const box = await boxOf(card);
    await page.mouse.move(box.x + box.width - 3, box.y + box.height - 3);
    await expectShown(copyTitle(card), false);
    await expectShown(copyCompany(card), false);
    await page.mouse.move(line.x + line.width + 120, line.y + 4);
    await expectShown(copyCompany(card), false);
    await expectShown(copyTitle(card), false);
  });

  test("pointing at Copy company name puts the chip color behind the company's name, and not behind the rest of the line", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    const name = card.getByText(COMPANY, { exact: true });
    const line = card.getByText(COMPANY_LINE, { exact: true });
    await expect(name).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const before = await boxOf(line);

    await line.hover();
    await expect(name).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await copyCompany(card).hover();

    await expect(name).toHaveCSS("background-color", CHIP_COLOR);
    await expect(line).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const nameBox = await boxOf(name);
    const lineBox = await boxOf(line);
    expect(nameBox.width).toBeLessThan(lineBox.width / 2);
    expect(lineBox).toEqual(before);
    await expect(copyCompany(card)).toHaveCSS("background-color", CHIP_COLOR);
  });

  test("Tab from the title's link reaches Copy title, which shows, and Enter on it copies the title", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    await headingOf(card).getByRole("link").focus();

    await page.keyboard.press("Tab");

    await expect(copyTitle(card)).toBeFocused();
    await expectShown(copyTitle(card), true);
    await expect(copyTitle(card)).toHaveCSS("outline-width", "2px");
    await page.keyboard.press("Enter");
    await expect(liveRegion(headingOf(card))).toHaveText(COPIED);
    expect(await clipboardText(page)).toBe(TITLE);
    await expect(page).toHaveURL("/");
  });

  test("a second press after 1 second keeps Copied for 1.5 seconds from the second press, and then the live region is empty", async ({
    page,
  }) => {
    await page.clock.install();
    const { card } = await startOnMatches(page);
    await page.clock.pauseAt(Date.now() + RESULT_MILLISECONDS * 10);
    const live = liveRegion(headingOf(card));
    await expect(live).toHaveText("");
    const announced = await countAnnouncements(live);

    await titleText(card).hover();
    await copyTitle(card).click();
    await expect.poll(announced).toBe(1);
    await expect(copyTitle(card)).toHaveAttribute("data-state", "copied");
    await page.clock.runFor(1000);
    await copyTitle(card).click();
    await expect.poll(announced).toBe(2);
    await page.clock.runFor(1400);

    await expect(live).toHaveText(COPIED);
    await expect(copyTitle(card)).toHaveAttribute("data-state", "copied");
    await page.clock.runFor(200);
    await expect(live).toHaveText("");
    await expect(copyTitle(card)).not.toHaveAttribute("data-state");
  });

  test("shows Could not copy when the clipboard is refused, and Copied after a press that works", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    await refuseClipboard(page);

    await titleText(card).hover();
    await copyTitle(card).click();

    await expect(liveRegion(headingOf(card))).toHaveText(COULD_NOT_COPY);
    await expect(copyTitle(card)).toContainText(COULD_NOT_COPY);
    await expect(copyTitle(card)).toBeEnabled();
    await expect(copyTitle(card)).toHaveCSS(
      "background-color",
      "rgb(255, 255, 255)",
    );
    await allowClipboard(page);
    await copyTitle(card).click();

    await expect(liveRegion(headingOf(card))).toHaveText(COPIED);
    await expect(copyTitle(card)).not.toContainText(COULD_NOT_COPY);
    expect(await clipboardText(page)).toBe(TITLE);
  });

  test("keeps Could not copy inside the title's box and the company line's, wherever the last word ends", async ({
    page,
  }) => {
    seedFullJob({ key: "many", title: MANY_WORDS, isSaved: false });
    seedFullJob({ key: "long", title: LONG_TITLE, isSaved: false });
    await startSignedIn(page);
    await refuseClipboard(page);
    let hasCovered = false;

    for (const title of [MANY_WORDS, LONG_TITLE]) {
      const card = cardOf(page, title);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: LAPTOP.height });
        await titleText(card, title).hover();
        await copyTitle(card).click();
        await expect(copyTitle(card)).toContainText(COULD_NOT_COPY);
        const heading = await boxOf(headingOf(card));
        const button = await boxOf(copyTitle(card));
        expect(button.x).toBeGreaterThanOrEqual(heading.x - 1);
        expect(button.x + button.width).toBeLessThanOrEqual(
          heading.x + heading.width + 1,
        );
        expect(button.y).toBeGreaterThanOrEqual(heading.y - 1);
        expect(button.y + button.height).toBeLessThanOrEqual(
          heading.y + heading.height + 1,
        );
        const lastWordEnd = await titleText(card, title).evaluate((text) => {
          const rects = text.getClientRects();
          return rects[rects.length - 1].right;
        });
        hasCovered ||=
          heading.x + heading.width - lastWordEnd < NEAR_FULL_PIXELS;
      }
    }

    expect(hasCovered).toBe(true);
  });

  test("puts the icon back after the last word once a moved Could not copy has gone", async ({
    page,
  }) => {
    seedFullJob({ title: MANY_WORDS, isSaved: false });
    await startSignedIn(page);
    await refuseClipboard(page);
    const card = cardOf(page, MANY_WORDS);
    let moved = 0;

    for (const width of WIDTHS.filter((_, step) => step % 5 === 0)) {
      await page.setViewportSize({ width, height: LAPTOP.height });
      const before = await boxOf(copyTitle(card));
      await titleText(card, MANY_WORDS).hover();
      await copyTitle(card).click();
      await expect(copyTitle(card)).toContainText(COULD_NOT_COPY);
      const failed = await boxOf(copyTitle(card));
      moved = Math.max(moved, before.x - failed.x);
      await expect(copyTitle(card)).not.toHaveAttribute("data-state");
      expect(await boxOf(copyTitle(card))).toEqual(before);
    }

    expect(moved).toBeGreaterThan(0);
  });

  test("keeps Could not copy inside the company line's box", async ({
    page,
  }) => {
    const long = `Company${"Wonderfulorganization".repeat(4)}`;
    seedFullJob({ key: "company", company: long, isSaved: false });
    await startSignedIn(page);
    await refuseClipboard(page);
    const card = cardOf(page, TITLE);

    for (const width of WIDTHS.filter((_, step) => step % 5 === 0)) {
      await page.setViewportSize({ width, height: LAPTOP.height });
      await card.getByText(long).first().hover();
      await copyCompany(card).click();
      await expect(copyCompany(card)).toContainText(COULD_NOT_COPY);
      const line = await boxOf(
        card.locator("p").filter({ hasText: long }).first(),
      );
      const button = await boxOf(copyCompany(card));
      expect(button.x).toBeGreaterThanOrEqual(line.x - 1);
      expect(button.x + button.width).toBeLessThanOrEqual(
        line.x + line.width + 1,
      );
      expect(button.y).toBeGreaterThanOrEqual(line.y - 1);
      expect(button.y + button.height).toBeLessThanOrEqual(
        line.y + line.height + 1,
      );
    }
  });

  test("keeps Copy company name inside the card in a narrow window, also where the line is full", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    const rooms: number[] = [];

    for (const width of NARROW_WIDTHS) {
      await page.setViewportSize({ width, height: LAPTOP.height });
      const { x, width: cardWidth } = await boxOf(card);
      const button = await boxOf(copyCompany(card));
      rooms.push(x + cardWidth - button.x - button.width);
    }

    expect(Math.min(...rooms)).toBeGreaterThanOrEqual(0);
    expect(Math.min(...rooms)).toBeLessThan(FULL_LINE_PIXELS);
  });

  test("an Unverified card copies its title too", async ({ page }) => {
    seedPostings([posting({ key: "unread", title: "Unread job" })], "missing");
    await startSignedIn(page);
    await page.goto("/?view=unverified");
    const card = cardOf(page, "Unread job");

    await titleText(card, "Unread job").hover();
    await copyTitle(card).click();

    await expect(liveRegion(headingOf(card))).toHaveText(COPIED);
    expect(await clipboardText(page)).toBe("Unread job");
    await expect(copyCompany(card)).toHaveCount(1);
  });

  test("the card at the top of a job's page copies its title", async ({
    page,
  }) => {
    const { id } = seedFullJob({ isSaved: false });
    await openJob(page, id);
    const header = headerCard(page);

    await titleText(header).hover();
    await copyTitle(header).click();

    await expect(liveRegion(headingOf(header))).toHaveText(COPIED);
    expect(await clipboardText(page)).toBe(TITLE);
    await expect(page).toHaveURL(`/jobs/${String(id)}`);
  });
});

test.describe("the copy buttons where the device cannot hover", () => {
  test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

  test("a card has neither button", async ({ page }) => {
    const { card } = await startOnMatches(page);

    await expect(headingOf(card)).toBeVisible();
    await expect(copyTitle(card)).toHaveCount(0);
    await expect(copyCompany(card)).toHaveCount(0);
    await expect(card.getByRole("button", { name: /^Copy/ })).toHaveCount(0);
  });
});
