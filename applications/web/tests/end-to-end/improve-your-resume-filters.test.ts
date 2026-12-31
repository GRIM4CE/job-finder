import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { expect, type Locator, type Page } from "@playwright/test";
import { seedAskingJob } from "./asking-job-state.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const PATH = "/profile/improve-your-resume";
const BEING_WORKED_OUT = "Your filters are being worked out.";
const COULD_NOT = "Your filters could not be worked out. Retry";
const NO_MATCH = "No jobs match these filters.";
// The most a panel stands under its tile's row.
const MOST_UNDER_ROW = 12;

const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend", "Design systems"],
  rolesRuledOut: [],
  industriesPreferred: ["Health", "Music"],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

// Seeded in this order, so the last group's postings have the highest ids and
// lead a panel's lines. Frontend holds 12 jobs, Design systems 10, Health 10 and
// Music 12.
const GROUPS = [
  {
    company: "Alder",
    count: 10,
    words: "Frontend work at a Health company.",
    technologies: ["React", "Figma", "Grafana", "Helm", "Jenkins", "Kafka"],
  },
  {
    company: "Birch",
    count: 10,
    words: "Design systems and tooling at a Music company.",
    technologies: [
      "React",
      "Angular",
      "Babel",
      "Cypress",
      "Deno",
      "Docker",
      "Ember",
      "Storybook",
    ],
  },
  {
    company: "Cedar",
    count: 2,
    words: "Frontend work at a Music company.",
    technologies: ["React"],
  },
];

// The profile first, so that the jobs are scored against it.
function seedFilterJobs(): void {
  seedProfileVersion({ picks: PICKS });
  for (const { company, count, words, technologies } of GROUPS) {
    for (let number = 1; number <= count; number += 1) {
      seedAskingJob({
        company: `${company} ${String(number)}`,
        title: "Engineer",
        words,
        technologies,
      });
    }
  }
}

// The jobs sorted under the filters by the worker, and the page open.
async function startWithFilters(page: Page): Promise<void> {
  seedFilterJobs();
  await runWorkerUntilIdle();
  await startSignedIn(page);
  await page.goto(PATH);
}

const main = (page: Page) => page.getByRole("main");

const kinds = (page: Page) =>
  main(page).getByRole("group", { name: "Kinds of job" }).getByRole("button");

const industries = (page: Page) =>
  main(page).getByRole("group", { name: "Industries" }).getByRole("button");

const chip = (page: Page, name: string) =>
  main(page).getByRole("button", { name: new RegExp(`^${name} \\d+$`) });

const tileOf = (page: Page, name: string) =>
  main(page).getByRole("button", { name: new RegExp(`% ${name}$`) });

const panelOf = (page: Page, name: string) =>
  main(page).getByRole("region", { name, exact: true });

const countLine = (page: Page, count: number) =>
  main(page).getByText(
    `${String(count)} jobs. Bigger tiles are asked for more.`,
  );

const filterLine = (page: Page) => main(page).getByRole("status");

const retryButton = (page: Page) =>
  main(page).getByRole("button", { name: "Retry" });

async function expectChips(
  page: Page,
  [ofKinds, ofIndustries]: readonly [string[], string[]],
): Promise<void> {
  await expect(kinds(page)).toHaveText(ofKinds);
  await expect(industries(page)).toHaveText(ofIndustries);
}

const UNPRESSED_CHIPS = [
  ["Frontend 12", "Design systems 10"],
  ["Health 10", "Music 12"],
] as [string[], string[]];

async function expectFirstPage(page: Page): Promise<void> {
  await expectChips(page, UNPRESSED_CHIPS);
  await expect(countLine(page, 22)).toBeVisible();
  await expect(tileOf(page, "Figma")).toHaveAccessibleName("45% Figma");
  await expect(main(page).locator('[aria-pressed="true"]')).toHaveCount(0);
}

async function expectPressed(pressed: Locator): Promise<void> {
  await expect(pressed).toHaveAttribute("aria-pressed", "true");
  await expect(pressed).toBeFocused();
}

// The panel stands right under the row its tile is in.
async function expectUnderRow(page: Page, name: string): Promise<void> {
  await expect
    .poll(async () => {
      const tile = await boxOf(tileOf(page, name));
      const panel = await boxOf(panelOf(page, name));
      const gap = panel.y - (tile.y + tile.height);
      return gap >= 0 && gap <= MOST_UNDER_ROW;
    })
    .toBe(true);
}

const companiesOf = (page: Page, name: string) =>
  panelOf(page, name)
    .getByRole("listitem")
    .getByText(/^Engineer, /);

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`the filters at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`change the count, the shares and what is pressed, keep the focus, and bring the first page back${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await startWithFilters(page);
      await expectFirstPage(page);
      await expectNoSidewaysScroll(page, viewport.width);

      await chip(page, "Frontend").click();

      await expectPressed(chip(page, "Frontend"));
      await expect(countLine(page, 12)).toBeVisible();
      await expect(tileOf(page, "Figma")).toHaveAccessibleName("83% Figma");
      await expectChips(page, [
        ["Frontend 12", "Design systems 10"],
        ["Health 10", "Music 2"],
      ]);

      await chip(page, "Health").click();

      await expectPressed(chip(page, "Health"));
      await expect(countLine(page, 10)).toBeVisible();
      await expect(tileOf(page, "Figma")).toHaveAccessibleName("100% Figma");
      await expectChips(page, [
        ["Frontend 10", "Design systems 0"],
        ["Health 10", "Music 2"],
      ]);
      await expectNoSidewaysScroll(page, viewport.width);

      await chip(page, "Health").click();
      await chip(page, "Frontend").click();

      await expect(chip(page, "Frontend")).toBeFocused();
      await expectFirstPage(page);
    });
  });
}

test.describe(`the filters and the tiles at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("leave an open panel under its tile's new row with the lines of the jobs left, and close it with its tile", async ({
    page,
  }) => {
    await startWithFilters(page);
    await tileOf(page, "React").click();
    await expect(companiesOf(page, "React")).toHaveText([
      "Engineer, Cedar 2",
      "Engineer, Cedar 1",
      "Engineer, Birch 10",
    ]);

    await chip(page, "Health").click();

    await expect(companiesOf(page, "React")).toHaveText([
      "Engineer, Alder 10",
      "Engineer, Alder 9",
      "Engineer, Alder 8",
    ]);
    await expect(
      panelOf(page, "React").getByText("10 of 10 jobs ask for it."),
    ).toBeVisible();
    await expectUnderRow(page, "React");

    // The tiles change with the motion, so each press is waited for.
    await chip(page, "Health").click();
    await expect(countLine(page, 22)).toBeVisible();
    await tileOf(page, "Figma").click();
    await expectUnderRow(page, "Figma");
    const before = await boxOf(tileOf(page, "Figma"));

    await chip(page, "Health").click();

    await expect(countLine(page, 10)).toBeVisible();
    await expectUnderRow(page, "Figma");
    const after = await boxOf(tileOf(page, "Figma"));
    expect(after.y).toBeLessThan(before.y);

    await chip(page, "Health").click();
    await expect(countLine(page, 22)).toBeVisible();
    await tileOf(page, "Storybook").click();
    await expect(panelOf(page, "Storybook")).toBeVisible();

    await chip(page, "Health").click();

    await expect(tileOf(page, "Storybook")).toHaveCount(0);
    await expect(panelOf(page, "Storybook")).toHaveCount(0);

    // The panel stays shut when its tile comes back.
    await chip(page, "Health").click();
    await expect(tileOf(page, "Storybook")).toBeVisible();
    await expect(panelOf(page, "Storybook")).toHaveCount(0);
  });

  test("say that no job matches, with no tile, and start with nothing pressed after a reload", async ({
    page,
  }) => {
    await startWithFilters(page);
    await main(page)
      .getByRole("button", { name: "Show everything" })
      .or(tileOf(page, "React"))
      .first()
      .waitFor();

    await chip(page, "Design systems").click();
    await chip(page, "Health").click();

    await expect(main(page).getByText(NO_MATCH)).toBeVisible();
    await expect(tileOf(page, "[A-Za-z.]+")).toHaveCount(0);
    await expect(main(page).getByRole("heading", { level: 2 })).toHaveCount(0);
    await expect(
      main(page).getByRole("button", { name: "Show everything" }),
    ).toHaveCount(0);
    await expectChips(page, [
      ["Frontend 10", "Design systems 0"],
      ["Health 0", "Music 10"],
    ]);

    await page.reload();

    await expectFirstPage(page);
  });
});

type Motions = { readonly __motions?: boolean[] };

// For each view transition, whether the one before it was still running.
async function recordMotions(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const motions: boolean[] = [];
    Object.assign(window, { __motions: motions });
    const start = document.startViewTransition.bind(document);
    let isRunning = false;
    document.startViewTransition = (update) => {
      motions.push(isRunning);
      isRunning = true;
      const motion = start(update);
      const end = () => {
        isRunning = false;
      };
      motion.finished.then(end, end);
      return motion;
    };
  });
}

const motionsOf = (page: Page) =>
  page.evaluate(() => (window as Motions).__motions);

test.describe(`the motion of the filters at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("ends with a second press and starts the next, which leaves the page as both together make it", async ({
    page,
  }) => {
    await recordMotions(page);
    await startWithFilters(page);

    await chip(page, "Frontend").click();
    await chip(page, "Health").click();

    await expect(countLine(page, 10)).toBeVisible();
    await expect(chip(page, "Frontend")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(chip(page, "Health")).toHaveAttribute("aria-pressed", "true");
    await expect(tileOf(page, "Figma")).toHaveAccessibleName("100% Figma");
    // The first starts with none running, and the second while it runs.
    expect(await motionsOf(page)).toEqual([false, true]);
  });

  test("is none with reduce motion set, and the tiles change at once", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordMotions(page);
    await startWithFilters(page);

    await chip(page, "Frontend").click();

    await expect(tileOf(page, "Figma")).toHaveAccessibleName("83% Figma");
    expect(await motionsOf(page)).toEqual([]);
  });
});

const sortTasks = () =>
  withDatabase((database) =>
    database
      .prepare(
        "SELECT status, payload FROM task WHERE kind = 'sort_by_profile_filters' AND status <> 'done' ORDER BY id",
      )
      .all()
      .map((row) => ({ ...row })),
  );

function removeSortTasks(): void {
  withDatabase((database) => {
    database.exec("DELETE FROM task WHERE kind = 'sort_by_profile_filters'");
  });
}

// Jobs with nothing sorted, and no task left to sort them.
async function startWithNothingSorted(page: Page): Promise<void> {
  seedFilterJobs();
  removeSortTasks();
  await startSignedIn(page);
  await page.goto(PATH);
  await expect(filterLine(page)).toHaveText(COULD_NOT);
}

test.describe(`filters that could not be worked out at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("say so, and are there after Retry, the worker and a reload @smoke", async ({
    page,
  }) => {
    await startWithNothingSorted(page);
    await expect(kinds(page)).toHaveCount(0);

    await retryButton(page).click();

    await expect(filterLine(page)).toHaveText(BEING_WORKED_OUT);
    await expect(retryButton(page)).toHaveCount(0);
    expect(sortTasks()).toEqual([
      { status: "queued", payload: '{"ignoreBudget":true}' },
    ]);

    await runWorkerUntilIdle();
    await page.reload();

    await expect(filterLine(page)).toHaveCount(0);
    await expectFirstPage(page);
  });

  test("queue nothing on a Retry without a session, which ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startWithNothingSorted(page);
    await forgetSession(page);

    await retryButton(page).click();

    await expectSignInScreen(page);
    expect(sortTasks()).toEqual([]);
  });
});

test.describe(`a role added on About you at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("keeps the old filters while the new are worked out, then shows them", async ({
    page,
  }) => {
    await startWithFilters(page);
    await page.goto("/profile");
    const wanted = page
      .getByRole("region", { name: "Roles", exact: true })
      .getByLabel("Want", { exact: true });
    await wanted.fill("Tooling");
    await wanted.press("Enter");
    await saveButton(page).click();
    await expect.poll(sortTasks).toEqual([{ status: "queued", payload: "{}" }]);

    await page.goto(PATH);

    await expect(filterLine(page)).toHaveText(BEING_WORKED_OUT);
    await expect(retryButton(page)).toHaveCount(0);
    await expectChips(page, UNPRESSED_CHIPS);

    await runWorkerUntilIdle();
    await page.reload();

    await expect(filterLine(page)).toHaveCount(0);
    await expectChips(page, [
      ["Frontend 12", "Design systems 10", "Tooling 10"],
      ["Health 10", "Music 12"],
    ]);
  });
});
