import { type Locator, type Page, expect } from "@playwright/test";
import {
  posting,
  seedModelSpend,
  seedPostingToRead,
  test,
  withDatabase,
} from "./database-state.ts";
import { retryButton, unreadCard } from "./job-page-screen.ts";
import {
  cards,
  expectNoSidewaysScroll,
  openFirstJob,
  LAPTOP,
  modelSpend,
  runWorkerUntilIdle,
  startSignedIn,
  expectListOption,
  expectShownList,
} from "./screen-actions.ts";
import { TEST_DAILY_CAP_DOLLARS } from "./test-server.ts";

// The fake listing client answers this with a page no reader reads, so the
// worker asks the fake Claude client about it.
const NO_READER_ADDRESS = "https://jobs.example.com/listing/1";
const SKIPPED_TEXT = "Skipped: over the model budget.";
const MICRODOLLARS_PER_DOLLAR = 1_000_000;
const MICRODOLLARS_PER_CENT = 10_000;
const CENTS_PER_DOLLAR = 100;
const SEEDED_SHARE = 0.4;
const SEEDED_CALLS = 3;
const OVER_BUDGET_CALLS = 2;
const ACCENT_FILL = "rgb(70, 177, 201)";
const DIVIDER_TRACK = "rgb(230, 220, 206)";

// The daily cap times the UTC day of the month.
function allowanceMicrodollars(): number {
  return (
    TEST_DAILY_CAP_DOLLARS * MICRODOLLARS_PER_DOLLAR * new Date().getUTCDate()
  );
}

function dollars(microdollars: number): string {
  const cents = Math.round(microdollars / MICRODOLLARS_PER_CENT);
  return `$${(cents / CENTS_PER_DOLLAR).toFixed(2)}`;
}

function nextMonthName(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  ).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
}

function seedPlatformEngineer(): void {
  seedPostingToRead(
    posting({
      key: "platform-engineer",
      title: "Platform Engineer",
      company: "Kestrel Works",
      location: "Remote",
      url: NO_READER_ADDRESS,
    }),
  );
}

// The row's name and its count run together in its text.
function pagesReadRow(page: Page) {
  return modelSpend(page)
    .locator("div")
    .filter({ hasText: /^Job pages read by Claude\d+$/ });
}

async function fillShare(page: Page): Promise<number> {
  const meter = modelSpend(page).getByRole("meter");
  const track = await meter.boundingBox();
  const fill = await meter.locator("div").boundingBox();
  expect(track).not.toBeNull();
  expect(fill).not.toBeNull();
  return (fill?.width ?? 0) / (track?.width ?? 1);
}

async function backgroundOf(locator: Locator): Promise<string> {
  return locator.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
}

function readerOfListing(): string | null {
  return withDatabase(
    (database) =>
      (
        database.prepare("SELECT reader FROM listing").get() as {
          reader: string | null;
        }
      ).reader,
  );
}

test.describe("a page no reader reads", () => {
  test.use({ viewport: LAPTOP });

  test("after the worker asks Claude, the posting is in Search and not in Unverified, and Settings counts one page @smoke", async ({
    page,
  }) => {
    seedPlatformEngineer();
    await startSignedIn(page);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expectShownList(page, "Matches 1");
    await expect(
      cards(page).getByRole("heading", { name: "Platform Engineer" }),
    ).toBeVisible();
    await expectListOption(page, "Unverified 0");
    expect(readerOfListing()).toBe("claude");
    await page.goto("/settings");
    await expect(pagesReadRow(page)).toHaveText("Job pages read by Claude1");
  });
});

test.describe("over the model budget, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("the worker skips the read, the card in Unverified and the job's page say so, and Retry on the page reads it past the allowance @smoke", async ({
    page,
  }) => {
    seedModelSpend(
      allowanceMicrodollars() + MICRODOLLARS_PER_DOLLAR,
      OVER_BUDGET_CALLS,
    );
    seedPlatformEngineer();
    await startSignedIn(page);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expect(page.getByText("No postings yet")).toHaveCount(0);
    await expect(page.getByText("No new jobs")).toBeVisible();
    await page.goto("/?view=unverified");
    const card = cards(page);
    await expect(card).toHaveCount(1);
    await expect(card).toContainText(SKIPPED_TEXT);
    await expect(
      card.getByRole("button", { name: "Save", exact: true }),
    ).toBeVisible();
    await expectNoSidewaysScroll(page, LAPTOP.width);
    await openFirstJob(page);
    const unread = unreadCard(page);
    await expect(unread).toContainText(SKIPPED_TEXT);
    await expect(unread.getByRole("heading")).toHaveText("Could not be read");
    await expectNoSidewaysScroll(page, LAPTOP.width);

    await retryButton(unread).click();

    await expect(unread).toContainText(`${SKIPPED_TEXT} Trying again soon.`);
    await expect(unread.getByRole("heading")).toHaveText("Not read yet");
    await expect(retryButton(unread)).toHaveCount(0);
    await runWorkerUntilIdle();
    await page.goto("/");
    await expectShownList(page, "Matches 1");
    await expect(page.getByText(SKIPPED_TEXT)).toHaveCount(0);
    await page.goto("/settings");
    await expect(pagesReadRow(page)).toHaveText(
      `Job pages read by Claude${String(OVER_BUDGET_CALLS + 1)}`,
    );
  });
});

test.describe("Settings, Model spend, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("shows the spend against the allowance, the bar, the daily line and the pages read", async ({
    page,
  }) => {
    const allowance = allowanceMicrodollars();
    const spend = Math.floor(allowance * SEEDED_SHARE);
    seedModelSpend(spend, SEEDED_CALLS);
    await startSignedIn(page);

    await page.goto("/settings");

    const section = modelSpend(page);
    await expect(
      section.getByRole("heading", { name: "Model spend", level: 2 }),
    ).toBeVisible();
    await expect(
      section.getByText(
        `${dollars(spend)} of ${dollars(allowance)} so far this month`,
      ),
    ).toBeVisible();
    await expect(
      section.getByText(
        `$${TEST_DAILY_CAP_DOLLARS.toFixed(2)} a day. Days you don't use carry forward, and the budget starts fresh on ${nextMonthName()} 1.`,
      ),
    ).toBeVisible();
    await expect(section.getByRole("meter")).toHaveAttribute(
      "aria-valuetext",
      `${dollars(spend)} of ${dollars(allowance)}`,
    );
    expect(await fillShare(page)).toBeCloseTo(SEEDED_SHARE, 1);
    const meter = section.getByRole("meter");
    expect(await backgroundOf(meter)).toBe(DIVIDER_TRACK);
    expect(await backgroundOf(meter.locator("div"))).toBe(ACCENT_FILL);
    await expect(pagesReadRow(page)).toHaveText(
      `Job pages read by Claude${String(SEEDED_CALLS)}`,
    );
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});
