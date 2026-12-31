import { expect, type Page } from "@playwright/test";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedSavedJobs,
  test,
} from "./database-state.ts";
import {
  cards,
  changeTo,
  dismissCard,
  expectTitles,
  LAPTOP,
  pageControls,
  pagesMenu,
  saveCard,
  startSignedIn,
  expectShownList,
} from "./screen-actions.ts";

const PAGE_SIZE = 20;
const FORTY_FIVE = 45;
const TWENTY_TWO = 22;
const TWENTY_ONE = 21;
const CARDS_LEFT = 2;
const MAX_ROW_WIDTH = 320;
const ROW_GAP = 12;
const LINK_HEIGHT = 32;

// "Job 1" is the newest.
function jobTitle(number: number): string {
  return `Job ${String(number)}`;
}

function titleRange(first: number, last: number): string[] {
  return Array.from({ length: last - first + 1 }, (_unused, index) =>
    jobTitle(first + index),
  );
}

function jobs(count: number) {
  return Array.from({ length: count }, (_unused, index) =>
    posting({
      key: `job-${String(index + 1)}`,
      title: jobTitle(index + 1),
      firstSeenAt: minutesAgo(index + 1),
    }),
  );
}

// A saved view lists the job saved last first, so "Job 1" is saved last.
function savedJobs(count: number) {
  return jobs(count).toReversed();
}

async function openNew(page: Page, count: number, address = "/") {
  seedPostings(jobs(count));
  await startSignedIn(page);
  await page.goto(address);
}

async function expectPage(page: Page, position: string) {
  await expect(pageControls(page)).toContainText(position);
}

function previous(page: Page) {
  return pageControls(page).getByRole("link", { name: "Previous" });
}

function next(page: Page) {
  return pageControls(page).getByRole("link", { name: "Next" });
}

test.describe("going through Search 20 at a time", () => {
  test("pages through 45 jobs with Next and Previous @smoke", async ({
    page,
  }) => {
    await openNew(page, FORTY_FIVE);

    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expectShownList(page, "Matches 45");
    await expectPage(page, "Page 1 of 3");
    await expect(next(page)).toBeVisible();
    await expect(previous(page)).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");

    await next(page).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");

    await expectTitles(page, titleRange(PAGE_SIZE + 1, 2 * PAGE_SIZE));
    await expectPage(page, "Page 2 of 3");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(previous(page)).toBeVisible();
    await expect(next(page)).toBeVisible();

    await next(page).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "3");

    await expect(cards(page)).toHaveCount(FORTY_FIVE - 2 * PAGE_SIZE);
    await expectPage(page, "Page 3 of 3");
    await expect(next(page)).toHaveCount(0);
    await expectShownList(page, "Matches 45");

    await previous(page).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");

    await expectPage(page, "Page 2 of 3");
    await expectTitles(page, titleRange(PAGE_SIZE + 1, 2 * PAGE_SIZE));
  });

  test("saving the only card on page 2 shows the 20 jobs left, with no Pages navigation", async ({
    page,
  }) => {
    await openNew(page, TWENTY_ONE, "/?view=new&page=2");
    await expect(cards(page)).toHaveCount(1);

    await cards(page)
      .first()
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expectShownList(page, "Matches 20");
    await expect(pageControls(page)).toHaveCount(0);
  });

  test("saving and then dismissing the first card of a full page brings the next jobs up, and the page stays full", async ({
    page,
  }) => {
    await openNew(page, FORTY_FIVE);
    await expect(cards(page)).toHaveCount(PAGE_SIZE);

    await saveCard(page);
    await dismissCard(page);

    await expectTitles(
      page,
      titleRange(CARDS_LEFT + 1, PAGE_SIZE + CARDS_LEFT),
    );
    await expectShownList(page, "Matches 43");
  });
});

test.describe("a list with links to its pages, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("has one navigation named Pages menu and one named Pages", async ({
    page,
  }) => {
    seedSavedJobs(savedJobs(TWENTY_ONE));
    await startSignedIn(page);
    await page.goto("/?view=saved");
    await expect(cards(page)).toHaveCount(PAGE_SIZE);

    await expect(pagesMenu(page)).toHaveCount(1);
    await expect(
      page.getByRole("navigation", { name: "Pages", exact: true }),
    ).toHaveCount(1);
  });
});

test.describe("going through a stage view", () => {
  test("opens a job from page 2, returns to page 2 with Back to Saved and with the browser's Back", async ({
    page,
  }) => {
    seedSavedJobs(savedJobs(TWENTY_ONE));
    await startSignedIn(page);
    await page.goto("/?view=saved");
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expect(
      cards(page)
        .first()
        .getByRole("link", { name: jobTitle(1), exact: true }),
    ).toHaveAttribute("href", /^\/jobs\/\d+\?view=saved$/);

    await next(page).click();
    await page.waitForURL((url) => url.searchParams.get("page") === "2");
    await expect(cards(page)).toHaveCount(1);
    const link = cards(page)
      .first()
      .getByRole("heading", { level: 2 })
      .getByRole("link");
    await expect(link).toHaveAttribute("href", /\?view=saved&page=2$/);
    await link.click();
    await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));

    await page.getByRole("link", { name: "Back to Saved" }).click();

    await page.waitForURL((url) => url.search === "?view=saved&page=2");
    await expectPage(page, "Page 2 of 2");
    await expect(cards(page)).toHaveCount(1);

    await cards(page)
      .first()
      .getByRole("heading", { level: 2 })
      .getByRole("link")
      .click();
    await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
    await page.goBack();

    await page.waitForURL((url) => url.search === "?view=saved&page=2");
    await expect(cards(page)).toHaveCount(1);
  });

  test("dismissing from page 2 returns to page 2, and another pick leaves the link back to it", async ({
    page,
  }) => {
    seedSavedJobs(savedJobs(TWENTY_TWO));
    await startSignedIn(page);
    await page.goto("/?view=saved&page=2");
    await expect(cards(page)).toHaveCount(2);
    const link = cards(page)
      .first()
      .getByRole("heading", { level: 2 })
      .getByRole("link");

    await link.click();
    await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
    await changeTo(page, "Dismissed");

    expect(new URL(page.url()).search).toBe("?view=saved&page=2");
    await expect(cards(page)).toHaveCount(1);

    await cards(page)
      .first()
      .getByRole("heading", { level: 2 })
      .getByRole("link")
      .click();
    await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
    await changeTo(page, "Applied");

    await expect(
      page.getByRole("link", { name: "Back to Saved" }),
    ).toHaveAttribute("href", "/?view=saved&page=2");
  });
});

test.describe("the controls", () => {
  test("sit 12px under the last card, at most 320px wide, with links 32px tall", async ({
    page,
  }) => {
    await openNew(page, TWENTY_ONE, "/?view=new&page=2");
    await next(page).waitFor({ state: "detached" });

    const row = await pageControls(page).boundingBox();
    const card = await cards(page).last().boundingBox();
    const link = await previous(page).boundingBox();

    expect(row?.width).toBeLessThanOrEqual(MAX_ROW_WIDTH);
    expect((row?.y ?? 0) - ((card?.y ?? 0) + (card?.height ?? 0))).toBe(
      ROW_GAP,
    );
    expect(link?.height).toBe(LINK_HEIGHT);
  });
});
