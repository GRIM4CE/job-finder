import {
  changeSavedJobStatus,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import { expect, type Page } from "@playwright/test";
import { minutesAgo, test, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { filtersButton, pickList } from "./filter-screen.ts";
import { countJobs } from "./job-counts.ts";
import { cardOf, RED } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectSignInScreen,
  expectTitles,
  forgetSession,
  LAPTOP,
  PHONE,
  pickStatus,
  pressFromOrigin,
  sortSelect,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";
import { expectShownSort, seedListSort } from "./sort-screen.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const MINUTES_PER_DAY = 1440;
// Two boxes in one place sit this close, in pixels.
const PLACE_TOLERANCE = 2;

type SeededMove = readonly [status: SavedJobStatus, daysAgo: number];

// A saved job moved on the given days. Without a score it has no badge.
function seedMovedJob(
  title: string,
  moves: readonly SeededMove[],
  worthApplying?: number,
): number {
  const { id } = seedReadJob({
    key: title,
    title,
    isSaved: true,
    isScored: worthApplying !== undefined,
    worthApplying,
    postedAt: minutesAgo(20 * MINUTES_PER_DAY),
  });
  withDatabase((database) => {
    const saved = database
      .prepare("SELECT id FROM saved_job WHERE posting_id = ?")
      .get(id) as { id: number };
    for (const [status, daysAgo] of moves) {
      const at = minutesAgo(daysAgo * MINUTES_PER_DAY);
      changeSavedJobStatus(database, {
        savedJobId: saved.id,
        postingId: id,
        status,
        at,
        recordedAt: at,
      });
    }
  });
  return id;
}

async function openView(page: Page, view: string): Promise<void> {
  await startSignedIn(page);
  await page.goto(`/?view=${view}`);
}

test.describe(`the status select on a card at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("moves one job after the other without leaving the list, and each card leaves @smoke", async ({
    page,
  }) => {
    seedMovedJob("Third", [["applied", 3]]);
    seedMovedJob("Second", [["applied", 2]]);
    seedMovedJob("First", [["applied", 1]]);
    await openView(page, "applied");
    await expectTitles(page, ["First", "Second", "Third"]);
    const first = cardOf(page, "First");
    await expect(first.getByText("Applied yesterday")).toHaveCount(1);
    await expect(first.getByText(/^Posted /)).toHaveCount(0);

    const select = statusSelect(cardOf(page, "First"));
    await select.click();
    await expect(page).toHaveURL("/?view=applied");
    await expect(select).toBeFocused();
    await select.selectOption("interviewing");
    await expectTitles(page, ["Second", "Third"]);
    await statusSelect(cardOf(page, "Third")).selectOption("dismissed");
    await expectTitles(page, ["Second"]);

    await expect(page).toHaveURL("/?view=applied");
    expect(countJobs()).toMatchObject({ applied: 1, interviewing: 1 });
    await page.goto("/?view=interviewing");
    const moved = cardOf(page, "First");
    await expect(statusSelect(moved)).toHaveValue("interviewing");
    await expect(moved.getByText("Applied yesterday")).toBeVisible();
    await expect(moved.getByText("Interviewed today")).toBeVisible();
    await expect(moved.getByText(/^Posted /)).toHaveCount(0);
  });

  test("keeps the card in Closed when one end status replaces another", async ({
    page,
  }) => {
    seedMovedJob("Ended", [
      ["applied", 5],
      ["rejected", 1],
    ]);
    await openView(page, "closed");
    const card = cardOf(page, "Ended");
    await expect(
      card.getByText("Rejected after applying, yesterday"),
    ).toHaveCSS("color", RED);

    await statusSelect(card).selectOption("withdrawn");

    await expect(
      card.getByText("Withdrawn after applying, today"),
    ).toBeVisible();
    await expect(statusSelect(card)).toHaveValue("withdrawn");
    await expect(cards(page)).toHaveCount(1);
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the status select on a card at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("is in the same place on the card and on the job's page, with the title, company line, badge, link and dates", async ({
      page,
    }) => {
      const id = seedMovedJob(
        "Placed",
        [
          ["applied", 5],
          ["interviewing", 1],
        ],
        88,
      );
      await openView(page, "interviewing");
      const onList = await placesOf(page);

      await page.goto(`/jobs/${String(id)}`);

      const onPage = await placesOf(page);
      for (const [name, place] of Object.entries(onList)) {
        expect(
          Math.abs(onPage[name].right - place.right),
          `${name}, from the right`,
        ).toBeLessThanOrEqual(PLACE_TOLERANCE);
        expect(
          Math.abs(onPage[name].edge - place.edge),
          `${name}, from the ${viewport === PHONE ? "bottom" : "top"}`,
        ).toBeLessThanOrEqual(PLACE_TOLERANCE);
      }
    });
  });
}

// The page has no summary, where the card has one, and the two differ in
// height, so a place under it is measured from the card's bottom.
async function placesOf(
  page: Page,
): Promise<Record<string, { right: number; edge: number }>> {
  const card = page
    .getByRole("main")
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { level: 2, name: "Placed" }) });
  const box = await boxOf(card);
  const isPhone = page.viewportSize()?.width === PHONE.width;
  const parts = {
    badge: card.getByRole("button", { name: /^Worth applying/ }),
    link: card.getByRole("link", { name: "Posting link" }),
    applied: card.getByText(/^Applied /),
    interviewing: card.getByText("Interviewed yesterday"),
    select: statusSelect(card),
  };
  const places: Record<string, { right: number; edge: number }> = {};
  for (const [name, part] of Object.entries(parts)) {
    const place = await boxOf(part);
    const fromTop = place.y - box.y;
    places[name] = {
      right: box.x + box.width - (place.x + place.width),
      edge: isPhone && name !== "badge" ? box.height - fromTop : fromTop,
    };
  }
  return places;
}

test.describe("the change from a card", () => {
  test.beforeEach(async ({ page }) => {
    seedMovedJob("Guarded", []);
    await openView(page, "saved");
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, () =>
        pickStatus(page, "Applied"),
      );

      expect(answered).toBe(status);
      expect(countJobs()).toMatchObject({ saved: 1, applied: 0 });
    });
  }

  test("without a session changes nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await forgetSession(page);

    await pickStatus(page, "Applied");

    await expectSignInScreen(page);
    expect(countJobs()).toMatchObject({ saved: 1, applied: 0 });
  });
});

test(`the sort is at the right edge of the cards on every list at ${String(LAPTOP.width)} px wide`, async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP);
  seedReadJob({ key: "new", title: "New one" });
  seedMovedJob("Applied one", [["applied", 1]]);
  await startSignedIn(page);

  await page.goto("/?view=applied");
  const sort = await boxOf(sortSelect(page));
  const card = await boxOf(cards(page).first());
  expect(Math.abs(sort.x + sort.width - (card.x + card.width))).toBeLessThan(
    PLACE_TOLERANCE,
  );
  // On Search the filter icon is at the right, and the sort is beside it.
  await page.goto("/");
  const searchSort = await boxOf(sortSelect(page));
  const icon = await boxOf(filtersButton(page));
  expect(icon.x).toBeGreaterThan(searchSort.x + searchSort.width);
  expect(icon.x + icon.width).toBeLessThanOrEqual(card.x + card.width);
});

test(`every outlined dropdown has one width, whatever it holds, at ${String(LAPTOP.width)} px wide`, async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP);
  seedReadJob({ key: "new", title: "New one" });
  seedMovedJob("Saved one", []);
  seedMovedJob("Interviewing one", [["interviewing", 1]]);
  await startSignedIn(page);

  const widths = new Set<number>();
  for (const address of [
    "/",
    "/?view=unverified",
    "/?view=saved",
    "/?view=interviewing",
  ]) {
    await page.goto(address);
    await expect(page.getByRole("main")).toBeVisible();
    for (const select of await page.getByRole("combobox").all()) {
      const border = await select.evaluate(
        (element) => getComputedStyle(element).borderTopWidth,
      );
      if (border !== "0px") {
        widths.add(Math.round((await boxOf(select)).width));
      }
    }
  }

  expect(widths.size).toBe(1);
});

test.describe("the sort of a section", () => {
  test.use({ viewport: LAPTOP });

  test("stays after a move, on the way to a job's page and back", async ({
    page,
  }) => {
    seedMovedJob("Lower", [["applied", 1]], 70);
    seedMovedJob("Middle", [["applied", 2]], 80);
    seedMovedJob("Higher", [["applied", 3]], 95);
    seedListSort("applied", "score");
    await startSignedIn(page);
    await page.goto("/?view=applied");

    await statusSelect(cardOf(page, "Middle")).selectOption("offer");
    await expectTitles(page, ["Higher", "Lower"]);
    // The link covers the whole card, so press its words: the card's center can
    // be on another line.
    await cardOf(page, "Higher").getByText("Higher", { exact: true }).click();
    await page.getByRole("link", { name: "Back to Applied" }).click();

    await expect(page).toHaveURL("/?view=applied");
    await expectShownSort(page, "Sort by score");
    await expectTitles(page, ["Higher", "Lower"]);
  });

  test("by score on Matches stays when another list of Search is shown", async ({
    page,
  }) => {
    seedReadJob({ key: "a", title: "Newer", worthApplying: 65 });
    seedReadJob({
      key: "b",
      title: "Older",
      worthApplying: 92,
      postedAt: minutesAgo(300),
    });
    seedReadJob({ key: "c", title: "Low", worthApplying: 20 });
    await startSignedIn(page);
    await expectTitles(page, ["Newer", "Older"]);

    await sortSelect(page).selectOption({ label: "Sort by score" });
    await expectTitles(page, ["Older", "Newer"]);
    await pickList(page, "Low scores 1");

    await expect(page).toHaveURL("/?view=low");
    await expectShownSort(page, "Sort by score");
    await expectTitles(page, ["Low"]);
  });
});
