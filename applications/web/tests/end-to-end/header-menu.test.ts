import { expect, type Page } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedSavedJobs,
  test,
} from "./database-state.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  boxOf,
  chooseEntry,
  currentEntries,
  expectNoSidewaysScroll,
  expectSamePage,
  markPage,
  menuButton,
  menuEntry,
  openMenu,
  PHONE,
  pagesMenu,
  seedJobWithStatus,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { seedConnectedGmail } from "./mail-state.ts";

const SHORT_PHONE = { width: PHONE.width, height: 600 };
const MINUTES_SINCE_MAIL_CHECK = 59;
const ALL_SECTIONS = [
  "Search 1",
  "Saved 1",
  "Reviewing 1",
  "Applied 1",
  "Interviewing 1",
  "Offer 1",
  "Closed 1",
  ...PAGE_LINKS,
];

function seedOneJobInEverySection() {
  seedPostings([posting({ key: "match", title: "Match" })]);
  seedSavedJobs([posting({ key: "saved", title: "Saved job" })]);
  seedJobWithStatus("reviewing", "reviewing");
  seedJobWithStatus("applied", "applied");
  seedJobWithStatus("interviewing", "interviewing");
  seedJobWithStatus("offer", "offer");
  seedJobWithStatus("rejected", "rejected");
}

function seedMatchSavedAndRejected() {
  seedPostings([posting({ key: "match", title: "Match" })]);
  seedSavedJobs([posting({ key: "saved", title: "Saved job" })]);
  seedJobWithStatus("rejected", "rejected");
}

function lines(page: Page) {
  return pagesMenu(page).getByRole("separator");
}

async function expectMenuClosedAndFocused(
  page: Page,
  name: string,
): Promise<void> {
  await expect(menuButton(page, name)).toBeFocused();
  await expect(menuButton(page, name)).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(pagesMenu(page)).toBeHidden();
}

test.describe(`the header menu at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("with a match, a saved job and a rejected job, the button reads Search and the menu lists Search 1, Saved 1, Closed 1, Analytics, Profile and Settings with a line before Closed and one after it", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await expect(sidebar(page)).toBeHidden();
    await expect(menuButton(page, "Search")).toBeVisible();

    await menuButton(page, "Search").click();

    await expect(pagesMenu(page).getByRole("link")).toHaveText([
      "Search 1",
      "Saved 1",
      "Closed 1",
      ...PAGE_LINKS,
    ]);
    await expect(lines(page)).toHaveCount(2);
    const [saved, closed, profile] = await Promise.all(
      ["Saved 1", "Closed 1", "Profile"].map((name) =>
        boxOf(menuEntry(page, name)),
      ),
    );
    const beforeClosed = await boxOf(lines(page).first());
    const afterClosed = await boxOf(lines(page).last());
    expect(beforeClosed.y).toBeGreaterThan(saved.y + saved.height);
    expect(closed.y).toBeGreaterThan(beforeClosed.y);
    expect(afterClosed.y).toBeGreaterThan(closed.y + closed.height);
    expect(profile.y).toBeGreaterThan(afterClosed.y);
    await expect(menuEntry(page, "Search 1")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(currentEntries(page)).toHaveCount(1);
  });

  test("choosing Saved, then Settings, then Search ends on each address with the menu closed and the button named for it and focused, without loading the page again @smoke", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await markPage(page);

    await chooseEntry(page, "Saved 1");

    await page.waitForURL((url) => url.search === "?view=saved");
    await expectMenuClosedAndFocused(page, "Saved");

    await chooseEntry(page, "Settings");

    await page.waitForURL((url) => url.pathname === "/settings");
    await expectMenuClosedAndFocused(page, "Settings");

    await chooseEntry(page, "Search 1");

    await page.waitForURL((url) => url.search === "?view=new");
    await expectMenuClosedAndFocused(page, "Search");
    await expectSamePage(page);
  });

  test("choosing the section that is already open closes the menu and leaves the focus on the button, by a press and by Enter", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await page.goto("/?view=saved");
    await markPage(page);

    await chooseEntry(page, "Saved 1");

    await expectMenuClosedAndFocused(page, "Saved");
    expect(new URL(page.url()).search).toBe("?view=saved");

    await openMenu(page);
    await menuEntry(page, "Saved 1").focus();
    await page.keyboard.press("Enter");

    await expectMenuClosedAndFocused(page, "Saved");
    expect(new URL(page.url()).search).toBe("?view=saved");
    await expectSamePage(page);
  });

  test("choosing a section and then Settings with Enter closes the menu, and the button is named for the page and focused", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await openMenu(page);
    await menuEntry(page, "Closed 1").focus();

    await page.keyboard.press("Enter");

    await page.waitForURL((url) => url.search === "?view=closed");
    await expectMenuClosedAndFocused(page, "Closed");
    await openMenu(page);
    await menuEntry(page, "Settings").focus();

    await page.keyboard.press("Enter");

    await page.waitForURL((url) => url.pathname === "/settings");
    await expectMenuClosedAndFocused(page, "Settings");
  });

  test("with the menu open, Back closes it and leaves the focus on the button, and so does Forward", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await chooseEntry(page, "Saved 1");
    await page.waitForURL((url) => url.search === "?view=saved");
    await expectMenuClosedAndFocused(page, "Saved");

    await openMenu(page);
    await page.goBack();

    await page.waitForURL((url) => url.search === "");
    await expectMenuClosedAndFocused(page, "Search");

    await openMenu(page);
    await page.goForward();

    await page.waitForURL((url) => url.search === "?view=saved");
    await expectMenuClosedAndFocused(page, "Saved");
  });

  test("with the focus inside the open menu, Back closes it and leaves the focus on the button", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await chooseEntry(page, "Saved 1");
    await page.waitForURL((url) => url.search === "?view=saved");
    await openMenu(page);
    await menuEntry(page, "Closed 1").focus();

    await page.goBack();

    await page.waitForURL((url) => url.search === "");
    await expectMenuClosedAndFocused(page, "Search");
  });

  test("Back with the menu open to a page the browser loaded afresh shows that page with the menu closed", async ({
    page,
  }) => {
    seedMatchSavedAndRejected();
    await startSignedIn(page);
    await page.goto("/settings");
    await chooseEntry(page, "Closed 1");
    await page.waitForURL((url) => url.search === "?view=closed");
    await openMenu(page);

    await page.goBack();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(menuButton(page, "Settings")).toBeVisible();
    await expect(pagesMenu(page)).toBeHidden();
  });

  test("the longest name, Interviewing, and the mail line fit side by side in the header, and neither the header nor the open menu makes the page scroll sideways", async ({
    page,
  }) => {
    seedOneJobInEverySection();
    seedConnectedGmail({ lastPolledAt: minutesAgo(MINUTES_SINCE_MAIL_CHECK) });
    await startSignedIn(page);

    await page.goto("/?view=interviewing");

    const button = await boxOf(menuButton(page, "Interviewing"));
    const mail = await boxOf(page.getByRole("banner").getByText(/^Mail /));
    expect(button.x + button.width).toBeLessThanOrEqual(mail.x);
    expect(mail.x + mail.width).toBeLessThanOrEqual(PHONE.width);
    await expectNoSidewaysScroll(page, PHONE.width);
    await openMenu(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

test.describe(`the header menu at ${SHORT_PHONE.width} by ${SHORT_PHONE.height} px`, () => {
  test.use({ viewport: SHORT_PHONE });

  test("lets every entry of all seven sections be reached, and pressed", async ({
    page,
  }) => {
    seedOneJobInEverySection();
    await startSignedIn(page);
    await openMenu(page);

    for (const name of ALL_SECTIONS) {
      const entry = menuEntry(page, name);
      await entry.scrollIntoViewIfNeeded();
      const box = await boxOf(entry);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(SHORT_PHONE.height);
    }
    await menuEntry(page, "Settings").click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expectMenuClosedAndFocused(page, "Settings");
  });
});
