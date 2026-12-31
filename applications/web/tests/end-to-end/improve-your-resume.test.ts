import { findPostingRead } from "@job-finder/database/deep-read-queries";
import { insertSuggestedSkillNames } from "@job-finder/database/suggested-skill-name-queries";
import { expect, type Page } from "@playwright/test";
import { seedAskingJob } from "./asking-job-state.ts";
import { test, withDatabase } from "./database-state.ts";
import {
  ratingTasks,
  removeRatingTasks,
  seedSkillJob,
  sentenceOf,
  storeRatedBank,
} from "./rated-bank-state.ts";
import {
  boxOf,
  chooseEntry,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  menuButton,
  PHONE,
  runWorkerUntilIdle,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const PATH = "/profile/improve-your-resume";
const NAME = "Improve your resume";

// The weekly run's suggestion of a name for the first ask of a posting.
function suggestName(name: string, postingId: number): void {
  withDatabase((database) => {
    const askId = findPostingRead(database, postingId)?.asks[0].id;
    insertSuggestedSkillNames(database, {
      names: [{ name, askIds: [askId ?? 0] }],
      skillListVersion: 1,
      suggestedAt: new Date().toISOString(),
    });
  });
}

function main(page: Page) {
  return page.getByRole("main");
}

function tileOf(page: Page, name: string) {
  return main(page).getByRole("button").filter({ hasText: name });
}

function panelOf(page: Page, name: string) {
  return main(page).getByRole("region", { name, exact: true });
}

// Each open panel has one.
function closeButtons(page: Page) {
  return main(page).getByRole("button", { name: "Close", exact: true });
}

function sidebarEntry(page: Page, name: string) {
  return sidebar(page).getByRole("link", { name, exact: true });
}

async function openFromMenu(page: Page, isPhone: boolean): Promise<void> {
  if (isPhone) {
    await chooseEntry(page, "Profile");
    await expect(menuButton(page, "Profile")).toBeVisible();
    await chooseEntry(page, NAME);
    await expect(menuButton(page, NAME)).toBeVisible();
  } else {
    for (const name of ["Profile", NAME]) {
      await sidebarEntry(page, name).click();
    }
    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
  }
  await page.waitForURL((url) => url.pathname === PATH);
}

// Its bottom edge is above the other's top edge.
async function expectAbove(
  page: Page,
  [upper, lower]: readonly [string, string],
): Promise<void> {
  const tile = await boxOf(tileOf(page, upper));
  const panel = await boxOf(panelOf(page, lower));
  expect(panel.y).toBeGreaterThanOrEqual(tile.y + tile.height);
}

// Each the height of an entry whose name fits one line.
async function expectOneLineEntry(page: Page): Promise<void> {
  const entry = await boxOf(sidebarEntry(page, NAME));
  const other = await boxOf(sidebarEntry(page, "About you"));
  expect(entry.height).toBe(other.height);
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`${NAME} at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`opens from the menu and shows a tile's posting lines under its row${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedAskingJob({ company: "Harbor Health", technologies: ["React"] });
      seedAskingJob({
        company: "Pinecrest Software",
        technologies: ["React", "GraphQL"],
      });
      await startSignedIn(page);

      await openFromMenu(page, viewport === PHONE);

      await expect(main(page)).toContainText(
        "2 jobs. Bigger tiles are asked for more.",
      );
      await expect(main(page).getByRole("button")).toHaveText([
        "100%React",
        "50%GraphQL",
      ]);
      const tile = tileOf(page, "GraphQL");
      await expect(tile).toHaveAttribute("aria-expanded", "false");
      await expect(tile).not.toHaveAttribute("aria-controls");

      await tile.click();

      await expect(tile).toHaveAttribute("aria-expanded", "true");
      const panel = panelOf(page, "GraphQL");
      await expect(tile).toHaveAttribute(
        "aria-controls",
        (await panel.getAttribute("id")) ?? "no panel id",
      );
      await expect(panel).toContainText("1 of 2 jobs asks for it.");
      await expect(panel).toContainText("How jobs put it");
      await expect(panel.getByRole("listitem")).toHaveText([
        `${sentenceOf("GraphQL", "Pinecrest Software")}Engineer at Pinecrest Software, Pinecrest Software`,
      ]);
      await expectAbove(page, ["GraphQL", "GraphQL"]);
      await expectNoSidewaysScroll(page, viewport.width);
      if (viewport === LAPTOP) {
        await expectOneLineEntry(page);
      }

      await panel.getByRole("button", { name: "Close" }).click();

      await expect(panel).toHaveCount(0);
      await expect(tile).toHaveAttribute("aria-expanded", "false");
      await expectNoSidewaysScroll(page, viewport.width);
      if (viewport === LAPTOP) {
        await sidebarEntry(page, "Improve your skills").click();
        await page.waitForURL((url) => url.pathname === "/profile/growth");
        await expectOneLineEntry(page);
      }
    });
  });
}

test.describe(`${NAME} with many jobs at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("adds the small tiles on Show everything and takes them and their panel away again", async ({
    page,
  }) => {
    const JOBS = 11;
    for (let job = 1; job <= JOBS; job += 1) {
      seedAskingJob({
        company: `Company ${String(job)}`,
        technologies: job === 1 ? ["React", "Elixir"] : ["React"],
      });
    }
    await startSignedIn(page);
    await page.goto(PATH);
    await expect(tileOf(page, "React")).toHaveText("100%React");
    await expect(tileOf(page, "Elixir")).toHaveCount(0);

    await main(page).getByRole("button", { name: "Show everything" }).click();

    const small = tileOf(page, "Elixir");
    await expect(small).toHaveText("Elixir9%");
    await small.click();
    await expect(panelOf(page, "Elixir")).toContainText(
      "1 of 11 jobs asks for it.",
    );
    await expectAbove(page, ["Elixir", "Elixir"]);

    await main(page)
      .getByRole("button", { name: "Show the most asked for" })
      .click();

    await expect(small).toHaveCount(0);
    await expect(closeButtons(page)).toHaveCount(0);

    await main(page).getByRole("button", { name: "Show everything" }).click();

    // It was closed, not only hidden with its tile.
    await expect(small).toHaveAttribute("aria-expanded", "false");
    await expect(closeButtons(page)).toHaveCount(0);
  });

  test("puts the panel under a row that stops short of the column", async ({
    page,
  }) => {
    // The technology at each place is asked by this many of the jobs.
    const asked: readonly (readonly [string, number])[] = [
      ["Astro", 11],
      ["Ember", 9],
      ["Remix", 7],
      ["Svelte", 6],
      ["Solid", 4],
    ];
    for (let job = 0; job < 14; job += 1) {
      seedAskingJob({
        company: `Company ${String(job)}`,
        technologies: asked
          .filter(([, jobCount]) => job < jobCount)
          .map(([name]) => name),
      });
    }
    await startSignedIn(page);
    await page.goto(PATH);
    const [alone, next] = [tileOf(page, "Astro"), tileOf(page, "Ember")];
    await expect(alone).toHaveText("79%Astro");
    expect((await boxOf(next)).y).toBeGreaterThan((await boxOf(alone)).y);

    await alone.click();

    await expectAbove(page, ["Astro", "Astro"]);
    expect((await boxOf(next)).y).toBeGreaterThan(
      (await boxOf(panelOf(page, "Astro"))).y,
    );
  });

  test("keeps one panel open, under its tile's row as the window narrows, and returns the focus on Close", async ({
    page,
  }) => {
    const technologies = ["Astro", "Ember", "Remix", "Svelte"];
    seedAskingJob({ company: "Harbor Health", technologies });
    await startSignedIn(page);
    await page.goto(PATH);
    const [first, second, third] = technologies.map((name) =>
      tileOf(page, name),
    );

    await first.click();

    await expect(closeButtons(page)).toHaveCount(1);
    // One row on a laptop, so the panel is under all four tiles.
    for (const name of technologies) {
      await expectAbove(page, [name, "Astro"]);
    }

    await page.setViewportSize(PHONE);

    // Two rows of two on a phone: the panel goes between them.
    await expect
      .poll(async () => (await boxOf(third)).y)
      .toBeGreaterThan((await boxOf(panelOf(page, "Astro"))).y);
    await expectAbove(page, ["Astro", "Astro"]);
    await expectAbove(page, ["Ember", "Astro"]);
    expect((await boxOf(second)).y).toBe((await boxOf(first)).y);
    await expectNoSidewaysScroll(page, PHONE.width);

    await page.setViewportSize(LAPTOP);
    await expect
      .poll(async () => (await boxOf(third)).y)
      .toBe((await boxOf(first)).y);

    await third.click();

    await expect(closeButtons(page)).toHaveCount(1);
    await expect(panelOf(page, "Remix")).toBeVisible();
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(third).toHaveAttribute("aria-expanded", "true");

    await panelOf(page, "Remix").getByRole("button", { name: "Close" }).click();

    await expect(closeButtons(page)).toHaveCount(0);
    await expect(third).toBeFocused();

    await second.click();
    await expect(panelOf(page, "Ember")).toBeVisible();
    await second.click();

    await expect(closeButtons(page)).toHaveCount(0);
    await expect(second).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe(`${NAME} with a name suggested for an ask at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("counts the job under the list's name and shows its posting's line", async ({
    page,
  }) => {
    seedAskingJob({ company: "Harbor Health", duties: [{ name: "testing" }] });
    const read = seedAskingJob({
      company: "Pinecrest Software",
      duties: [{ name: "release checks", isOther: true }],
    });
    suggestName("Testing", read);
    await startSignedIn(page);
    await page.goto(PATH);
    await expect(main(page).getByRole("button")).toHaveText(["100%Testing"]);

    await tileOf(page, "Testing").click();

    const panel = panelOf(page, "Testing");
    await expect(panel).toContainText("2 of 2 jobs ask for it.");
    await expect(panel.getByRole("listitem")).toHaveText([
      `${sentenceOf("release checks", "Pinecrest Software")}Engineer at Pinecrest Software, Pinecrest Software`,
      `${sentenceOf("testing", "Harbor Health")}Engineer at Harbor Health, Harbor Health`,
    ]);
  });
});

test.describe(`${NAME} with no saved job at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("says no saved job is read, and opens behind sign-in only @smoke", async ({
    page,
  }) => {
    seedAskingJob({
      company: "Harbor Health",
      technologies: ["React"],
      isSaved: false,
    });
    await startSignedIn(page);

    await page.goto(PATH);

    await expect(main(page)).toHaveText("No saved jobs read yet.");

    await forgetSession(page);
    await page.goto(PATH);

    await expectSignInScreen(page);
  });
});

const BEING_RATED = "Your bullets are being rated.";
const COULD_NOT_RATE = "The ratings of your bullets could not be made. Retry";
const WHITE = "rgb(255, 255, 255)";
const PALE_GREEN = "rgb(225, 234, 219)";
const PALE_RED = "rgb(242, 201, 184)";

function ratingLine(page: Page) {
  return main(page).getByRole("status");
}

function retryButton(page: Page) {
  return main(page).getByRole("button", { name: "Retry" });
}

// The word, the background and the name of one tile of each rating.
async function expectRatedTiles(page: Page): Promise<void> {
  const tiles = [
    ["Performance", "Strong", PALE_GREEN, "100%Strong"],
    ["Mentoring", "Strong", PALE_GREEN, "100%Strong1 bullet"],
    ["Communication", "Partial", WHITE, "100%Partial"],
    ["Accessibility", "Weak", PALE_RED, "100%Weak"],
    ["Professional experience", "Not rated", WHITE, "100%Not rated"],
  ] as const;
  for (const [name, rating, background, words] of tiles) {
    const tile = tileOf(page, name);
    await expect(tile).toHaveText(`${words}${name}`);
    await expect(tile).toHaveAccessibleName(new RegExp(rating));
    await expect(tile).toHaveCSS("background-color", background);
  }
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`${NAME} with a rated bank at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`shows each tile's rating, and what is missing from the closest bullet${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      storeRatedBank();
      seedSkillJob();
      await runWorkerUntilIdle();
      await startSignedIn(page);

      await page.goto(PATH);

      await expectRatedTiles(page);
      await expect(main(page).getByRole("listitem")).toHaveText([
        "Strong",
        "Partial",
        "Weak",
      ]);
      await expect(ratingLine(page)).toHaveCount(0);

      await tileOf(page, "Communication").click();

      const panel = panelOf(page, "Communication");
      await expect(panel).toContainText(
        "Partial. 1 bullet comes close. 1 of 1 job asks for it.",
      );
      await expect(panel.getByRole("listitem")).toHaveText([
        'Led a team of four to replace the agent portal.The line holds "Led a team".',
        `${sentenceOf("communication", "Harbor Health")}Title Harbor Health, Harbor Health`,
      ]);
      const bullets = await boxOf(
        panel.getByText("Closest bullets, and what is missing"),
      );
      const postings = await boxOf(panel.getByText("How jobs put it"));
      if (viewport === LAPTOP) {
        expect(bullets.y).toBe(postings.y);
        expect(bullets.x).toBeLessThan(postings.x);
      } else {
        expect(bullets.y).toBeLessThan(postings.y);
      }
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe(`${NAME} with ratings missing at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(() => {
    storeRatedBank();
    removeRatingTasks();
    seedSkillJob();
  });

  test("says they could not be made, and rates the tiles after Retry and the worker", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto(PATH);
    await expect(ratingLine(page)).toHaveText(COULD_NOT_RATE);
    await expect(tileOf(page, "Performance")).toHaveText(
      "100%Not ratedPerformance",
    );

    await retryButton(page).click();

    await expect(ratingLine(page)).toHaveText(BEING_RATED);
    await expect(retryButton(page)).toHaveCount(0);
    expect(ratingTasks()).toEqual([
      { status: "queued", payload: '{"ignoreBudget":true}' },
    ]);

    await runWorkerUntilIdle();
    await page.reload();

    await expect(ratingLine(page)).toHaveCount(0);
    await expectRatedTiles(page);
  });

  test("queues nothing on a Retry without a session, and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto(PATH);
    await expect(retryButton(page)).toBeVisible();
    await forgetSession(page);

    await retryButton(page).click();

    await expectSignInScreen(page);
    expect(ratingTasks()).toEqual([]);
  });
});

test.describe(`${NAME} with no copy of the resume bank at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("has no key, no rating and no line", async ({ page }) => {
    seedSkillJob();
    await startSignedIn(page);

    await page.goto(PATH);

    const tile = tileOf(page, "Performance");
    await expect(tile).toHaveAccessibleName("100% Performance");
    await expect(tile).toHaveCSS("background-color", WHITE);
    await expect(main(page).getByRole("listitem")).toHaveCount(0);
    await expect(ratingLine(page)).toHaveCount(0);
    await expect(main(page)).not.toContainText(/strong|partial|weak|rated/i);

    await tile.click();

    const panel = panelOf(page, "Performance");
    await expect(
      panel.getByText("1 of 1 job asks for it.", { exact: true }),
    ).toBeVisible();
    await expect(panel.getByRole("listitem")).toHaveCount(1);
    await expect(main(page)).not.toContainText(/strong|partial|weak|rated/i);
  });
});
