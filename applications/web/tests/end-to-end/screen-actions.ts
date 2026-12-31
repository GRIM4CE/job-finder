import { type Locator, type Page, expect } from "@playwright/test";
import {
  changeSavedJobStatus,
  insertSavedJob,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import { enrollFirstPasskey } from "@job-finder/sign-in/enrollment";
import { addSessionCookie } from "./access-state.ts";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedSavedJobs,
  withDatabase,
} from "./database-state.ts";
import {
  closeFilters,
  listLink,
  listRowName,
  openFilters,
} from "./filter-screen.ts";
import {
  launchWorkerUntilIdle,
  runWorkerOnce,
  SERVER_URL,
  SESSION_COOKIE_NAME,
} from "./test-server.ts";

export const PHONE = { width: 390, height: 844 };
export const LAPTOP = { width: 1280, height: 800 };

export async function expectNoSidewaysScroll(
  page: Page,
  width: number,
): Promise<void> {
  const widths = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    window: document.documentElement.clientWidth,
  }));
  expect(widths.window).toBe(width);
  expect(widths.content).toBeLessThanOrEqual(widths.window);
}

// A card's tags are list items too, and a job's heading is what tells a card
// from a tag.
export function cards(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 2 }) });
}

export function menuButton(page: Page, name?: string): Locator {
  return page
    .getByRole("banner")
    .getByRole("button", name === undefined ? {} : { name, exact: true });
}

export function pagesMenu(page: Page): Locator {
  return page.getByRole("navigation", { name: "Pages menu", exact: true });
}

export function menuEntry(page: Page, name: string): Locator {
  return pagesMenu(page).getByRole("link", { name, exact: true });
}

export function currentEntries(page: Page): Locator {
  return pagesMenu(page).locator('[aria-current="page"]');
}

export async function openMenu(page: Page): Promise<void> {
  const button = menuButton(page);
  if ((await button.getAttribute("aria-expanded")) !== "true") {
    await button.click();
  }
  await expect(pagesMenu(page)).toBeVisible();
}

// A count is read from the menu: it opens it, and Escape shuts it again.
async function expectMenuEntry(
  page: Page,
  name: string,
  isListed = true,
): Promise<void> {
  await openMenu(page);
  await expect(menuEntry(page, name)).toHaveCount(isListed ? 1 : 0);
  await page.keyboard.press("Escape");
  await expect(pagesMenu(page)).toBeHidden();
}

// The sections are in the sidebar on a laptop and in the menu on a phone.
export async function expectSectionEntry(
  page: Page,
  name: string,
): Promise<void> {
  if (await menuButton(page).isVisible()) {
    await expectMenuEntry(page, name);
    return;
  }
  await expect(
    sidebar(page).getByRole("link", { name, exact: true }),
  ).toBeVisible();
}

export async function chooseEntry(page: Page, name: string): Promise<void> {
  await openMenu(page);
  await menuEntry(page, name).click();
}

export async function expectShownList(
  page: Page,
  optionText: string,
): Promise<void> {
  await expect(listRowName(page, optionText)).toBeVisible();
}

// For a list the row does not show: its count is in the menu, which opens for
// the look and is shut again.
export async function expectListOption(
  page: Page,
  optionText: string,
): Promise<void> {
  await openFilters(page);
  await expect(listLink(page, optionText)).toHaveCount(1);
  await closeFilters(page);
}

// Inside the sidebar: the phone's menu has the same name.
export function sidebar(page: Page): Locator {
  return page
    .getByRole("complementary")
    .getByRole("navigation", { name: "Pages menu", exact: true });
}

export function pageControls(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("navigation", { name: "Pages", exact: true });
}

export function settingsRow(page: Page, name: string): Locator {
  return page
    .getByRole("region", { name: "Gmail", exact: true })
    .locator("div")
    .filter({
      has: page.getByRole("term").filter({ hasText: new RegExp(`^${name}$`) }),
    });
}

export async function expectTitles(
  page: Page,
  titles: string[],
): Promise<void> {
  await expect(cards(page).getByRole("heading", { level: 2 })).toHaveText(
    titles,
  );
}

const SAVE_DELAY_MILLISECONDS = 1500;

// Holds each change for a while, so the page can be looked at while the save is
// still running.
export async function slowDownSaves(page: Page): Promise<void> {
  await page.route(
    (url) => url.origin === SERVER_URL,
    async (route) => {
      if (route.request().method() === "POST") {
        await new Promise((resolve) =>
          setTimeout(resolve, SAVE_DELAY_MILLISECONDS),
        );
      }
      await route.fallback();
    },
  );
}

// It leaves the browser where signing in on the setup screen does, with no
// authenticator.
export async function startSignedIn(page: Page): Promise<void> {
  const enrolled = withDatabase((database) =>
    enrollFirstPasskey(database, {
      credentialId: "made-up-credential",
      publicKey: new Uint8Array([1, 2, 3]),
      signCount: 0,
      transports: ["internal"],
      name: "Made-up passkey",
    }),
  );
  if (enrolled === undefined) {
    throw new Error("A passkey is already stored, so none can be enrolled.");
  }
  await addSessionCookie(page.context(), enrolled.token);
  await page.goto("/");
}

export async function startWithThreePostings(page: Page): Promise<void> {
  seedPostings([
    posting({
      key: "middle",
      title: "Middle",
      location: "Remote",
      firstSeenAt: minutesAgo(30),
    }),
    posting({
      key: "oldest",
      title: "Oldest",
      location: "Remote",
      firstSeenAt: minutesAgo(90),
    }),
    posting({
      key: "newest",
      title: "Newest",
      company: "Halcyon Health",
      location: "Remote",
      firstSeenAt: minutesAgo(5),
    }),
  ]);
  await startSignedIn(page);
}

// It waits for the pressed card itself to leave: a paged list refills at once,
// so the count of cards may not drop.
async function leaveCard(
  page: Page,
  buttonName: "Save" | "Dismiss",
  position: number,
): Promise<void> {
  const card = cards(page).nth(position);
  const element = await card.elementHandle();
  await card.getByRole("button", { name: buttonName, exact: true }).click();
  await page.waitForFunction(
    (pressed) => pressed?.isConnected !== true,
    element,
  );
}

export async function saveCard(page: Page, position = 0): Promise<void> {
  await leaveCard(page, "Save", position);
}

export async function dismissCard(page: Page, position = 0): Promise<void> {
  await leaveCard(page, "Dismiss", position);
}

export async function startWithOneSavedJob(
  page: Page,
  location = "Remote",
): Promise<void> {
  seedPostings([
    posting({
      key: "design",
      title: "Design Engineer",
      company: "Halcyon Health",
      location,
    }),
  ]);
  await startSignedIn(page);
  await saveCard(page);
  await page.goto("/?view=saved");
}

// Moves a seeded job from the test's process, as another device would.
export function moveSavedJob(key: string, status: SavedJobStatus) {
  withDatabase((database) => {
    const row = database
      .prepare(
        "SELECT saved_job.id, posting_id FROM saved_job JOIN posting ON posting.id = posting_id WHERE canonical_key = ?",
      )
      .get(key) as { id: number; posting_id: number };
    const now = new Date().toISOString();
    changeSavedJobStatus(database, {
      savedJobId: row.id,
      postingId: row.posting_id,
      status,
      at: now,
      recordedAt: now,
    });
  });
}

export function seedJobWithStatus(key: string, status: SavedJobStatus) {
  seedSavedJobs([posting({ key, title: key })]);
  moveSavedJob(key, status);
}

// The link covers the card, so its middle can be under the company line. The
// title's own text is always clear.
export async function openFirstJob(page: Page): Promise<void> {
  await cards(page)
    .first()
    .getByRole("heading", { level: 2 })
    .getByRole("link")
    .locator("span")
    .click();
  await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
}

// On a job's page, or on one card of a list.
export function statusSelect(within: Page | Locator): Locator {
  return within.getByRole("combobox", { name: /^Status of / });
}

export function sortSelect(page: Page): Locator {
  return page.getByRole("combobox", { name: "Sort", exact: true });
}

// The History card's lines only: the page's other lists hold tags.
export function historyCard(page: Page): Locator {
  return page.getByRole("article", { name: "History", exact: true });
}

export function historyLines(page: Page): Locator {
  return historyCard(page).getByRole("listitem");
}

// Newest first, each with its date, its year and its 24-hour time.
export async function expectHistory(
  page: Page,
  moves: readonly string[],
): Promise<void> {
  await expect(historyLines(page)).toHaveText(
    moves.map(
      (move) =>
        new RegExp(`^${move}[A-Z][a-z]{2} \\d{1,2}, \\d{4} at \\d{2}:\\d{2}$`),
    ),
  );
}

export function jobTabs(page: Page): Locator {
  return page.getByRole("navigation", { name: "Job details", exact: true });
}

export function jobTab(page: Page, name: string): Locator {
  return jobTabs(page).getByRole("link", { name, exact: true });
}

// A saved job whose listing never was read: "none" has no listing at all.
export function seedUnreadSavedJob(
  key: string,
  listing: "waiting" | "missing" | "none",
): number {
  const [row] = seedPostings(
    [posting({ key, title: key })],
    listing === "none" ? "waiting" : listing,
  );
  return withDatabase((database) => {
    if (listing === "none") {
      database.prepare("DELETE FROM listing WHERE posting_id = ?").run(row.id);
    }
    insertSavedJob(database, row.id, new Date().toISOString());
    return row.id;
  });
}

export async function pickStatus(page: Page, name: string): Promise<void> {
  await statusSelect(page).selectOption({ label: name });
}

// Dismissed has no page, so the browser goes back to a view.
export async function changeTo(page: Page, name: string): Promise<void> {
  await pickStatus(page, name);
  if (name === "Dismissed") {
    await page.waitForURL((url) => url.pathname === "/");
    return;
  }
  await expect(historyLines(page).first()).toContainText(`to ${name}`);
}

export async function moveFirstJob(
  page: Page,
  view: string,
  name: string,
): Promise<void> {
  await page.goto(`/?view=${view}`);
  await openFirstJob(page);
  await changeTo(page, name);
}

// The page must be signed in.
export async function connectGmail(page: Page): Promise<void> {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Connect Gmail" }).click();
  await page.waitForURL((url) => url.pathname === "/settings");
  await expect(page.getByText("Connected, read-only")).toBeVisible();
}

export async function runWorker(
  environment: Readonly<Record<string, string>> = {},
): Promise<void> {
  const run = await runWorkerOnce(environment);
  expect(run.status, run.output).toBe(0);
}

// A task queued for later, such as the next mail check or a try after a
// refusal, is not due and is left.
export async function runWorkerUntilIdle(
  environment: Readonly<Record<string, string>> = {},
): Promise<void> {
  const run = await launchWorkerUntilIdle(environment);
  expect(run.status, run.output).toBe(0);
}

export const isSiteAddress = (url: URL) => url.origin === SERVER_URL;

// An undefined origin leaves the header out.
export async function pressFromOrigin(
  page: Page,
  origin: string | undefined,
  press: () => Promise<void>,
): Promise<number> {
  let status = 0;
  await page.route(isSiteAddress, async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    const headers = await route.request().allHeaders();
    delete headers.origin;
    const response = await route.fetch({
      headers: origin === undefined ? headers : { ...headers, origin },
    });
    status = response.status();
    await route.fulfill({ response });
  });
  await press();
  await expect.poll(() => status).not.toBe(0);
  await page.unroute(isSiteAddress);
  return status;
}

// It first waits for the page's own requests to finish: a response that arrives
// later, such as the answer to a prefetch, sets the cookie again.
export async function forgetSession(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies({ name: SESSION_COOKIE_NAME });
}

export async function expectSignInScreen(page: Page): Promise<void> {
  await page.waitForURL((url) => url.pathname === "/signin");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}

// The mark is gone when the browser loads the page again.
export async function markPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.assign(window, { isFirstLoad: true });
  });
}

export async function expectSamePage(page: Page): Promise<void> {
  expect(
    await page.evaluate(() => Reflect.get(window, "isFirstLoad") === true),
  ).toBe(true);
}

export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error("The element has no box.");
  }
  return box;
}

export function field(page: Page, label: string): Locator {
  return page.getByRole("main").getByLabel(label, { exact: true });
}

export function modelSpend(page: Page): Locator {
  return page.getByRole("region", { name: "Model spend", exact: true });
}

export function saveButton(within: Page | Locator): Locator {
  return within.getByRole("button", { name: "Save", exact: true });
}
