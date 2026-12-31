import {
  changeSavedJobStatus,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import {
  serverTimeZone,
  weekStart,
} from "@job-finder/utilities/time-formatting";
import { expect, type Page } from "@playwright/test";
import { weekLabelText } from "../../products/jobs/views/job-weeks.ts";
import { minutesAgo, test, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectTitles,
  LAPTOP,
  sortSelect,
  startSignedIn,
} from "./screen-actions.ts";

const MINUTES_PER_DAY = 1440;
const EDGE_TOLERANCE = 1;

// Posted and saved long before, so only the day of the move can name the week.
function seedAppliedJob(
  title: string,
  daysAgo: number,
  worthApplying: number,
): void {
  const longAgo = minutesAgo(60 * MINUTES_PER_DAY);
  const { id } = seedReadJob({
    key: title,
    title,
    postedAt: longAgo,
    firstSeenAt: longAgo,
    worthApplying,
  });
  withDatabase((database) => {
    insertSavedJob(database, id, longAgo);
    const saved = database
      .prepare("SELECT id FROM saved_job WHERE posting_id = ?")
      .get(id) as { id: number };
    const at = minutesAgo(daysAgo * MINUTES_PER_DAY);
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: id,
      status: "applied",
      at,
      recordedAt: at,
    });
  });
}

function weekName(time: string): string {
  return weekLabelText(weekStart(time, serverTimeZone()));
}

function weekLabels(page: Page) {
  return page.getByRole("main").getByText(/^Week of /);
}

function titlesInWeek(page: Page, name: string) {
  return page
    .getByRole("list", { name, exact: true })
    .getByRole("heading", { level: 2 });
}

test.describe(`the weeks of a list at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("put each job under the label of the week it reached the section, and go when the list is sorted by score", async ({
    page,
  }) => {
    seedAppliedJob("This week", 0, 65);
    seedAppliedJob("Also this week", 0, 70);
    seedAppliedJob("Week before", 7, 95);
    seedAppliedJob("Three weeks before", 21, 80);
    await startSignedIn(page);
    await page.goto("/?view=applied");

    const weeks = [0, 7, 21].map((days) =>
      weekName(minutesAgo(days * MINUTES_PER_DAY)),
    );
    await expect(weekLabels(page)).toHaveText(weeks);
    await expect(titlesInWeek(page, weeks[0])).toHaveText([
      "Also this week",
      "This week",
    ]);
    await expect(titlesInWeek(page, weeks[1])).toHaveText(["Week before"]);
    await expect(titlesInWeek(page, weeks[2])).toHaveText([
      "Three weeks before",
    ]);
    await expectNoSidewaysScroll(page, LAPTOP.width);

    const label = await boxOf(weekLabels(page).first());
    const card = await boxOf(cards(page).first());
    expect(Math.abs(label.x - card.x)).toBeLessThanOrEqual(EDGE_TOLERANCE);
    expect(
      Math.abs(label.x + label.width - (card.x + card.width)),
    ).toBeLessThanOrEqual(EDGE_TOLERANCE);

    await sortSelect(page).selectOption({ label: "Sort by score" });

    await expectTitles(page, [
      "Week before",
      "Three weeks before",
      "Also this week",
      "This week",
    ]);
    await expect(weekLabels(page)).toHaveCount(0);
  });
});
