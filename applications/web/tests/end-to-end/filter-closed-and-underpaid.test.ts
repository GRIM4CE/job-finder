import { type Page, expect } from "@playwright/test";
import { hasFilteredVerdict } from "@job-finder/database/filter-verdict-queries";
import { queueListingRead } from "@job-finder/database/listing-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  posting,
  seedPostings,
  seedPostingToFilter,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import {
  cards,
  expectSectionEntry,
  modelSpend,
  runWorkerUntilIdle,
  startSignedIn,
  expectShownList,
} from "./screen-actions.ts";

const MINIMUM_CENTS = 16_000_000;
// The fake listing client answers these with Built In pages: pay of up to
// $150,000 a year, a validThrough long past, and no pay at all.
const UNDERPAID_ADDRESS =
  "https://builtin.com/job/senior-frontend-engineer-scheduling-intake/9100001";
const CLOSED_ADDRESS =
  "https://builtin.com/job/staff-platform-engineer-billing/9100004";
const NO_PAY_ADDRESS =
  "https://builtin.com/job/senior-frontend-engineer-clinical-tools/9100002";

function seedWaitingPosting(key: string, title: string, url: string): number {
  const [row] = seedPostings([posting({ key, title, url })], "waiting");
  withDatabase((database) => {
    const now = new Date();
    queueListingRead(database, row.id, now, now);
  });
  return row.id;
}

// The row's name and its count run together in its text.
function locationsCheckedRow(page: Page) {
  return modelSpend(page)
    .locator("div")
    .filter({ hasText: /^Locations checked\d+$/ });
}

test.describe("closed and underpaid jobs", () => {
  test("after the worker reads and filters three Built In postings and checks the locations of two more, only the one with no pay and the remote one are in Search, and Settings counts the checks @smoke", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: MINIMUM_CENTS });
    storeBank();
    const underpaid = seedWaitingPosting(
      "underpaid",
      "Underpaid",
      UNDERPAID_ADDRESS,
    );
    const closed = seedWaitingPosting("closed", "Closed", CLOSED_ADDRESS);
    const noPay = seedWaitingPosting("no-pay", "No pay", NO_PAY_ADDRESS);
    const germany = seedPostingToFilter(
      posting({ key: "germany", title: "Germany Only Role" }),
      "Germany only",
    );
    const remote = seedPostingToFilter(
      posting({ key: "remote", title: "Remote Role" }),
      "Remote, United States",
    );
    await startSignedIn(page);

    await runWorkerUntilIdle();

    await page.goto("/");
    await expectShownList(page, "Matches 2");
    const titles = await cards(page)
      .getByRole("heading", { level: 2 })
      .allTextContents();
    expect(titles.toSorted()).toEqual(["No pay", "Remote Role"]);
    await expectSectionEntry(page, "Search 2");
    const filtered = withDatabase((database) => [
      hasFilteredVerdict(database, underpaid),
      hasFilteredVerdict(database, closed),
      hasFilteredVerdict(database, noPay),
    ]);
    expect(filtered).toEqual([true, true, false]);
    expect(
      withDatabase((database) => [
        hasFilteredVerdict(database, germany.id),
        hasFilteredVerdict(database, remote.id),
      ]),
    ).toEqual([true, false]);
    await page.goto("/settings");
    // The closed and the underpaid job are filtered before their location is
    // asked about; the one with no pay is asked about too.
    await expect(locationsCheckedRow(page)).toHaveText("Locations checked3");
  });
});
