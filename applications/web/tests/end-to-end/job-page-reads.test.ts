import { expect, type Locator, type Page } from "@playwright/test";
import {
  insertListingTry,
  type ListingTryOutcome,
} from "@job-finder/database/listing-try-queries";
import {
  minutesAgo,
  posting,
  seedPostings,
  seedPostingToRead,
  test,
  withDatabase,
} from "./database-state.ts";
import { partLink, qualityCard } from "./quality-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const PATH = "/analytics/app-quality";
// The fake listing client answers this with a page its Built In reader reads.
const READABLE_ADDRESS = "https://builtin.com/job/product-engineer/9100003";
// Old enough that the worker asks for none of these pages again.
const MINUTES_IN_THREE_DAYS = 4320;
const OTHER_COLUMNS = ["Week", "First try", "Second try", "Not read"];
// The narrowest width with the laptop's layout, where the card is narrowest.
const NARROW_LAPTOP = { width: 900, height: 800 };

// A LinkedIn job with the tries the worker would have kept for it.
function seedTriedJob(
  key: string,
  listing: "read" | "missing",
  outcomes: readonly ListingTryOutcome[],
): number {
  const [row] = seedPostings(
    [posting({ key, firstSeenAt: minutesAgo(MINUTES_IN_THREE_DAYS) })],
    listing,
  );
  withDatabase((database) => {
    for (const [index, outcome] of outcomes.entries()) {
      insertListingTry(database, {
        postingId: row.id,
        site: "linkedin",
        tryNumber: index + 1,
        outcome,
        triedAt: new Date().toISOString(),
      });
    }
  });
  return row.id;
}

// This week: 3 first tries with 1 read, 2 second tries with 1 read, 1 job not
// read and 1 read on its company's board.
function seedLinkedInWeek(): void {
  seedTriedJob("read-at-once", "read", ["read"]);
  seedTriedJob("read-later", "read", ["refused", "read"]);
  seedTriedJob("not-read", "missing", ["refused", "refused"]);
  const onBoard = seedTriedJob("on-board", "read", []);
  withDatabase((database) => {
    database
      .prepare("UPDATE listing SET company_board_url = ? WHERE posting_id = ?")
      .run("https://boards.greenhouse.io/northwindlabs/jobs/1", onBoard);
  });
}

function thisWeek(page: Page, table: Locator): Locator {
  return table
    .getByRole("row")
    .filter({
      has: page.getByRole("rowheader", { name: "This week", exact: true }),
    })
    .getByRole("cell");
}

// Where the words of each column after the first end, headings included, and
// how each value is drawn.
async function wordsOf(table: Locator) {
  return table
    .locator("thead th:not(:first-child), tbody td")
    .evaluateAll((cells) =>
      cells.map((cell) => {
        const words = cell.querySelector("span") ?? cell;
        const range = document.createRange();
        range.selectNodeContents(words.firstChild ?? words);
        const lines = [...range.getClientRects()];
        return {
          column: (cell as HTMLTableCellElement).cellIndex,
          isValue: cell.tagName === "TD",
          right: Math.round(Math.max(...lines.map((line) => line.right))),
          lineCount: new Set(lines.map((line) => Math.round(line.top))).size,
          numerals: getComputedStyle(words).fontVariantNumeric,
        };
      }),
    );
}

async function expectColumnsInLine(
  table: Locator,
  columnCount: number,
): Promise<void> {
  const words = await wordsOf(table);
  for (let column = 1; column < columnCount; column += 1) {
    const ends = words
      .filter((one) => one.column === column)
      .map((one) => one.right);
    expect(ends).toHaveLength(5);
    expect(new Set(ends).size, `column ${String(column)}`).toBe(1);
  }
  for (const value of words.filter((one) => one.isValue)) {
    expect(value.numerals).toContain("tabular-nums");
    expect(value.lineCount).toBe(1);
  }
}

for (const viewport of [LAPTOP, NARROW_LAPTOP, PHONE]) {
  test.describe(`Job pages at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`shows this week's tries for LinkedIn and Built In under Reading postings, in columns that fit${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedPostingToRead(
        posting({ key: "built-in", url: READABLE_ADDRESS, title: "Engineer" }),
      );
      seedLinkedInWeek();
      await startSignedIn(page);
      await runWorkerUntilIdle();

      await page.goto(PATH);
      await partLink(page, "Reading").click();

      const card = qualityCard(page, "Job pages");
      await expect(card.locator("p")).toHaveText([
        "LinkedIn refused 2 of 3 first tries this week.",
        "A second try was read 1 of 2 times.",
      ]);
      const above = await boxOf(qualityCard(page, "Reading postings"));
      expect((await boxOf(card)).y).toBeGreaterThanOrEqual(
        above.y + above.height,
      );
      await expect(card.locator("caption")).toHaveText([
        "LinkedIn",
        "Built In",
      ]);
      const linkedIn = card.getByRole("table", { name: "LinkedIn" });
      const builtIn = card.getByRole("table", { name: "Built In" });
      await expect(linkedIn.locator("tbody tr")).toHaveCount(4);
      await expect(builtIn.locator("tbody tr")).toHaveCount(4);
      await expect(linkedIn.getByRole("columnheader")).toHaveText([
        "Week",
        "On the company's board",
        "First try",
        "Second try",
        "Not read",
      ]);
      await expect(builtIn.getByRole("columnheader")).toHaveText(OTHER_COLUMNS);
      await expect(thisWeek(page, linkedIn)).toHaveText([
        "1",
        "1 of 3",
        "1 of 2",
        "1",
      ]);
      await expect(thisWeek(page, builtIn)).toHaveText(["1 of 1", "–", "0"]);
      await expectColumnsInLine(linkedIn, 5);
      await expectColumnsInLine(builtIn, OTHER_COLUMNS.length);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}
