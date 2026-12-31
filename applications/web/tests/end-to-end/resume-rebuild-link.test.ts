import { expect, type Locator, type Page } from "@playwright/test";
import { READ_SAVED_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import {
  BUILD_RESUME_TASK_KIND,
  findShownResume,
  finishResume,
} from "@job-finder/database/resume-queries";
import { listStatusEvents } from "@job-finder/database/saved-job-queries";
import {
  claimDueTask,
  completeTask,
  queueTask,
} from "@job-finder/database/task-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  ALL_OF_THE_ALLOWANCE,
  seedModelSpend,
  seedProfileVersion,
  test,
  withDatabase,
  withDatabaseWhile,
} from "./database-state.ts";
import {
  addressOf,
  gapsCard,
  noteDots,
  openJob,
  resumeCard,
  seedFullJob,
  statusOf,
} from "./job-page-screen.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import {
  addResume,
  blockSaves,
  buildByWorker,
  DESCRIPTION,
  PRESS_FAILED,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
} from "./resumes.ts";
import { RED } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSamePage,
  jobTab,
  markPage,
  PHONE,
  runWorkerUntilIdle,
  slowDownSaves,
} from "./screen-actions.ts";

const REBUILD = "Rebuild";
const REBUILDING = "Rebuilding";
const OVER_BUDGET = "Rebuild over budget";
const OUT_OF_DATE = "This resume is out of date.";
const FIRST_BANK = /^Graded (today|yesterday), on bank 1\.0\.$/;
const NEWER_BANK = /^Graded (today|yesterday), on bank 1\.1\.$/;
// The bullet the newer copy of the bank adds.
const NEW_LINE = "Wrote the end-to-end suite that gates every release.";
const OLD_LINE = "Led a team of four to replace the agent portal.";
// The laptop width, and high enough that the whole of a job's page fits.
const TALL_WINDOW = { width: 1280, height: 1400 };

// The first bank with one more bullet.
function storeBankWithOneMore(): void {
  storeBank(resumeFixtureBody("republished-resume"), "1.1.0");
}

// A newer copy that leaves a build nothing to put on the page, so that it fails.
function storeBankWithNoBullets(): void {
  const bank = JSON.parse(
    resumeFixtureBody("first-published-resume"),
  ) as object;
  storeBank(JSON.stringify({ ...bank, work: [], projects: [] }), "1.1.0");
}

function seedSavedJob(): number {
  seedProfileVersion();
  storeBank();
  return seedFullJob({ description: DESCRIPTION }).id;
}

// A saved job with a graded resume that proves nothing of its own. Returns the
// posting's id.
async function seedGradedJob(): Promise<number> {
  const id = seedSavedJob();
  await withDatabaseWhile(async (database) => {
    const savedJobId = savedJobIdOf(database, id);
    const jobs = [
      {
        heading: "Front-end Developer, Keystone Realty",
        dates: "2018 to 2022",
        lines: [{ bankBulletId: 1, text: OLD_LINE }],
      },
    ];
    await addResume(database, {
      savedJobId,
      content: { jobs, projects: [] },
      grade: "C",
    });
  });
  return id;
}

// A saved job with the resume the worker builds, gaps and notes included.
async function seedWorkerBuiltJob(): Promise<number> {
  const id = seedSavedJob();
  await buildByWorker(id);
  return id;
}

// Ends the build under way as failed and takes its tasks off the queue, as the
// worker would: the open page hears of the task's end, and a later build starts
// from its own press alone.
function failNewestBuild(postingId: number): void {
  withDatabase((database) => {
    const savedJobId = savedJobIdOf(database, postingId);
    const newest = findShownResume(database, savedJobId)?.newest;
    finishResume(database, newest?.id ?? 0, {
      state: "failed",
      lastError: "The AI did not answer.",
    });
    const kinds = [READ_SAVED_POSTING_TASK_KIND, BUILD_RESUME_TASK_KIND];
    const now = new Date();
    let task = claimDueTask(database, now, kinds);
    while (task !== undefined) {
      completeTask(database, task, now);
      task = claimDueTask(database, now, kinds);
    }
  });
}

function historyOf(postingId: number) {
  return withDatabase((database) =>
    listStatusEvents(database, savedJobIdOf(database, postingId)),
  );
}

function button(page: Page, name: string): Locator {
  return gapsCard(page).getByRole("button", { name, exact: true });
}

function newLine(page: Page): Locator {
  return resumeCard(page).getByText(NEW_LINE);
}

function outOfDate(page: Page): Locator {
  return gapsCard(page).getByText(OUT_OF_DATE);
}

// The link stands at the right of the foot line's words, on its line.
async function expectAtItsRight(left: Locator, right: Locator): Promise<void> {
  const [first, second] = [await boxOf(left), await boxOf(right)];
  expect(second.x).toBeGreaterThan(first.x + first.width);
  expect(second.y).toBeLessThan(first.y + first.height);
  expect(second.y + second.height).toBeGreaterThan(first.y);
}

// The notes link stands alone, over the foot line.
async function expectAbove(upper: Locator, lower: Locator): Promise<void> {
  const [first, second] = [await boxOf(upper), await boxOf(lower)];
  expect(first.y + first.height).toBeLessThan(second.y);
}

test("Rebuild shows once a newer bank copy is pulled, builds the resume from it without a reload, and goes @smoke", async ({
  page,
}) => {
  const id = await seedWorkerBuiltJob();
  const before = { status: statusOf(id), history: historyOf(id) };
  // The press shortens the page, and a scrolled one would be pulled up.
  await page.setViewportSize(TALL_WINDOW);
  await openJob(page, id, "?tab=resume&notes=on");
  const gaps = gapsCard(page);
  const graded = gaps.getByText(FIRST_BANK);
  await expect(graded).toBeVisible();
  await expect(outOfDate(page)).toHaveCount(0);
  await expect(button(page, REBUILD)).toHaveCount(0);

  storeBankWithOneMore();
  await page.reload();

  await markPage(page);
  const grade = gaps.getByText(/^Grade [ABCD]$/);
  const hideNotes = gaps.getByRole("link", { name: "Hide notes" });
  const firstGroup = gaps.getByRole("heading", { level: 3 }).first();
  const status = gaps.getByRole("status");
  await expect(graded).toBeVisible();
  await expect(grade).toBeVisible();
  await expect(status).toHaveText("");
  await expect(noteDots(page).first()).toBeVisible();
  await expect(newLine(page)).toHaveCount(0);
  await expectAtItsRight(outOfDate(page), button(page, REBUILD));
  await expectAbove(hideNotes, outOfDate(page));
  // The link's longer words take no other thing's place: it grows leftward.
  const places = async (pressed: string) => {
    const link = await boxOf(button(page, pressed));
    return [
      { right: link.x + link.width, y: link.y, height: link.height },
      await boxOf(outOfDate(page)),
      await boxOf(firstGroup),
    ];
  };
  // Focused first, so that the press scrolls nothing.
  await button(page, REBUILD).focus();
  const still = await places(REBUILD);

  await button(page, REBUILD).press("Enter");

  const rebuilding = button(page, REBUILDING);
  await expect(rebuilding).toBeDisabled();
  await expect(rebuilding).toBeFocused();
  await expect(status).toHaveText(REBUILDING);
  await expect(grade).toBeHidden();
  await expect(hideNotes).toBeHidden();
  await expect(noteDots(page)).toHaveCount(0);
  await expect(graded).toBeVisible();
  await expect(firstGroup).toBeVisible();
  await expect(resumeCard(page).getByText(OLD_LINE).first()).toBeVisible();
  expect(await places(REBUILDING)).toEqual(still);
  expect(addressOf(page)).toBe(`/jobs/${String(id)}?tab=resume&notes=on`);

  await runWorkerUntilIdle();

  await expect(gaps.getByText(NEWER_BANK)).toBeVisible({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
  await expect(newLine(page)).toBeVisible();
  await expect(grade).toBeVisible();
  await expect(hideNotes).toBeVisible();
  await expect(noteDots(page).first()).toBeVisible();
  await expect(outOfDate(page)).toHaveCount(0);
  await expect(gaps.getByRole("button")).toHaveCount(0);
  await expect(gaps.getByRole("heading", { name: "Gaps" })).toBeFocused();
  await expect(status).toHaveText("Rebuilt");
  await expectSamePage(page);
  expect({ status: statusOf(id), history: historyOf(id) }).toEqual(before);
});

test("a build that fails while the page is open turns the link to Failed, try again, until a reload @smoke", async ({
  page,
}) => {
  const id = await seedGradedJob();
  storeBankWithNoBullets();
  await openJob(page, id, "?tab=resume");

  await button(page, REBUILD).click();
  await expect(button(page, REBUILDING)).toBeVisible();
  await runWorkerUntilIdle();

  const again = button(page, PRESS_FAILED);
  await expect(again).toBeEnabled({ timeout: REFRESH_WAIT_MILLISECONDS });
  await expect(again).toHaveCSS("border-top-width", "0px");
  await expect(again).toHaveCSS("text-decoration-line", "underline");
  await expect(again).toHaveCSS("color", RED);
  await expect(gapsCard(page).getByRole("status")).toHaveText(PRESS_FAILED);
  await expect(gapsCard(page).getByText(FIRST_BANK)).toBeVisible();
  await expect(resumeCard(page).getByText(OLD_LINE)).toBeVisible();
  await jobTab(page, "Overview").click();
  await jobTab(page, "Resume").click();
  await expect(again).toBeVisible();

  await page.reload();

  await expect(button(page, REBUILD)).toBeVisible();
  await expect(resumeCard(page).getByText(OLD_LINE)).toBeVisible();
});

test("a press that cannot reach the server gives Failed, try again, and the next one starts the build @smoke", async ({
  page,
}) => {
  const id = await seedGradedJob();
  storeBankWithOneMore();
  await openJob(page, id, "?tab=resume");
  const unblock = await blockSaves(page);

  await button(page, REBUILD).press("Enter");

  const again = button(page, PRESS_FAILED);
  await expect(again).toBeEnabled();
  await expect(again).toBeFocused();
  await expect(again).toHaveCSS("color", RED);
  await expect(gapsCard(page).getByText(FIRST_BANK)).toBeVisible();
  await expect(
    gapsCard(page).getByRole("link", { name: "Show notes" }),
  ).toBeVisible();
  await jobTab(page, "Overview").click();
  await jobTab(page, "Resume").click();
  await expect(again).toBeVisible();

  await unblock();
  await slowDownSaves(page);
  await again.click();

  // Off with its words kept while the press is on its way.
  await expect(again).toBeDisabled();
  await expect(button(page, REBUILDING)).toBeVisible();
});

// A saved job built once, whose next build is skipped for the used budget,
// with the page open on it.
async function rebuildOverBudget(page: Page): Promise<number> {
  const id = await seedGradedJob();
  storeBankWithOneMore();
  seedModelSpend(ALL_OF_THE_ALLOWANCE, 1);
  await openJob(page, id, "?tab=resume");
  await button(page, REBUILD).click();
  await expect(button(page, REBUILDING)).toBeVisible();
  await runWorkerUntilIdle();
  await expect(button(page, OVER_BUDGET)).toBeEnabled({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
  return id;
}

test("with the budget used up, Rebuild over budget builds the new resume @smoke", async ({
  page,
}) => {
  await rebuildOverBudget(page);
  await expect(gapsCard(page).getByText(FIRST_BANK)).toBeVisible();

  await button(page, OVER_BUDGET).click();
  await expect(button(page, REBUILDING)).toBeVisible();
  await runWorkerUntilIdle();

  await expect(gapsCard(page).getByText(NEWER_BANK)).toBeVisible({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
  await expect(newLine(page)).toBeVisible();
  await expect(outOfDate(page)).toHaveCount(0);
});

test("Failed, try again goes past the budget after a press of Rebuild over budget", async ({
  page,
}) => {
  const id = await rebuildOverBudget(page);
  await button(page, OVER_BUDGET).click();
  await expect(button(page, REBUILDING)).toBeVisible();
  failNewestBuild(id);
  const again = button(page, PRESS_FAILED);
  await expect(again).toBeEnabled({ timeout: REFRESH_WAIT_MILLISECONDS });

  await again.click();
  await expect(button(page, REBUILDING)).toBeVisible();
  await runWorkerUntilIdle();

  await expect(gapsCard(page).getByText(NEWER_BANK)).toBeVisible({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
});

test.describe(`rebuilding at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("hides the notes and Hide notes on the resume alone, and brings them back @smoke", async ({
    page,
  }) => {
    const id = await seedWorkerBuiltJob();
    storeBankWithOneMore();
    await withDatabaseWhile(async (database) => {
      const savedJobId = savedJobIdOf(database, id);
      const building = { savedJobId, state: "building" } as const;
      const resumeId = await addResume(database, building);
      const now = new Date();
      queueTask(database, BUILD_RESUME_TASK_KIND, { resumeId }, now, now);
    });
    await openJob(page, id, "?tab=resume&open=resume&notes=on");
    const hideNotes = page.getByRole("link", { name: "Hide notes" });
    const heading = resumeCard(page).getByRole("heading", { name: "Resume" });
    await expect(resumeCard(page).getByText(OLD_LINE).first()).toBeVisible();
    await expect(hideNotes).toBeHidden();
    await expect(noteDots(page)).toHaveCount(0);
    const still = await boxOf(heading);

    failNewestBuild(id);

    await expect(hideNotes).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
    await expect(noteDots(page).first()).toBeVisible();
    expect(await boxOf(heading)).toEqual(still);
    expect(addressOf(page)).toBe(
      `/jobs/${String(id)}?tab=resume&open=resume&notes=on`,
    );

    await page.getByRole("link", { name: "Back to the job" }).click();

    // The page was open while it ran.
    await expectAtItsRight(outOfDate(page), button(page, PRESS_FAILED));
    await expectAbove(
      gapsCard(page).getByRole("link", { name: "Show notes" }),
      outOfDate(page),
    );
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
