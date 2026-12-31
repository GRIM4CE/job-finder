import { expect, type Locator, type Page } from "@playwright/test";
import { findBankVersion } from "@job-finder/database/bank-version-queries";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import {
  findDoneDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { listClearedSkills } from "@job-finder/database/growth-queries";
import { storeBank } from "./card-tags-screen.ts";
import { test, withDatabase, withDatabaseWhile } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { addResume, savedJobIdOf } from "./resumes.ts";
import {
  boxOf,
  chooseEntry,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  menuButton,
  PHONE,
  pressFromOrigin,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const PAGE_NAME = "Improve your skills";
const PATH = "/profile/growth";
const SKILL = "Kubernetes";
const KEPT_SKILL = "Terraform";
const CLOSE_LINE = "Ran the deploys of a small cluster.";

type AskingJob = {
  readonly company: string;
  readonly title: string;
  readonly postingLine: string;
  readonly label: "critical" | "preferred";
  // The line of its resume that comes close to the skill, if one does.
  readonly closeLine?: string;
};

const NEWER: AskingJob = {
  company: "Harbor Health",
  title: "Senior Frontend Engineer",
  postingLine: "Some Kubernetes would help.",
  label: "preferred",
};
const OLDER: AskingJob = {
  company: "Pinecrest Software",
  title: "Staff UI Engineer",
  postingLine: "You have run Kubernetes in production.",
  label: "critical",
  closeLine: CLOSE_LINE,
};
// Saved and built after a press.
const LATER: AskingJob = {
  company: "Juniper Labs",
  title: "Platform Engineer",
  postingLine: "Kubernetes is where our services run.",
  label: "preferred",
};

// A saved job with a built resume that does not prove the names, stored as the
// worker would leave it.
async function seedAskingJob(
  job: AskingJob,
  names: readonly string[] = [SKILL],
): Promise<number> {
  const description = `- ${job.postingLine}`;
  const { id } = seedReadJob({
    key: job.company,
    title: job.title,
    company: job.company,
    description,
    isSaved: true,
  });
  await withDatabaseWhile(async (database) => {
    addDeepRead(database, {
      postingId: id,
      kind: "save",
      asks: names.map((name) => ({
        name,
        kind: "technology",
        label: job.label,
        quotes: [job.postingLine],
      })),
    });
    const textHash = postingTextHash(description);
    const read = findDoneDeepRead(database, id, textHash, "save");
    const askIds = (read?.asks ?? []).map((ask) => ask.id);
    const [bullet] = findOrAddBankBullets(database, {
      bankVersionId: findBankVersion(database, 1)?.id ?? 0,
      bullets: [{ key: "lumen-video-feed", text: CLOSE_LINE }],
      now: new Date(),
    });
    const lines =
      job.closeLine === undefined
        ? []
        : [{ bankBulletId: bullet.id, text: job.closeLine }];
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      deepReadId: read?.latest.id,
      grade: "D",
      content: {
        jobs: [{ heading: "Engineer, Lumen Audio", dates: null, lines }],
        projects: [],
      },
      bullets: lines.map(() => ({
        bankBulletId: bullet.id,
        entryKey: "lumen",
        placement: "page" as const,
        position: 1,
        tweaks: [],
        askId: askIds[0],
        match: "soft" as const,
        reason: "Comes close.",
      })),
      asks: askIds.map((askId) => ({
        askId,
        coverage: lines.length > 0 ? ("soft" as const) : ("none" as const),
      })),
    });
  });
  return id;
}

function main(page: Page) {
  return page.getByRole("main");
}

async function openFromMenu(page: Page, isPhone: boolean): Promise<void> {
  if (isPhone) {
    await chooseEntry(page, "Profile");
    await expect(menuButton(page, "Profile")).toBeVisible();
    await chooseEntry(page, PAGE_NAME);
    await expect(menuButton(page, PAGE_NAME)).toBeVisible();
  } else {
    for (const name of ["Profile", PAGE_NAME]) {
      await sidebar(page).getByRole("link", { name, exact: true }).click();
    }
  }
  await page.waitForURL((url) => url.pathname === PATH);
}

// Every tile has the attribute, whether or not it is open.
function tiles(page: Page) {
  return main(page).locator("button[aria-expanded]");
}

function tileOf(page: Page, name: string) {
  return tiles(page).filter({ hasText: name });
}

function panelOf(page: Page, name: string) {
  return main(page).getByRole("region", { name, exact: true });
}

// Each open panel has one.
function closeButtons(page: Page) {
  return main(page).getByRole("button", { name: "Close", exact: true });
}

function firstLine(jobCount: number): string {
  const noun = jobCount === 1 ? "job" : "jobs";
  return `${String(jobCount)} saved ${noun}. Each dot is a job that asks for it.`;
}

// Opens the skill's tile and presses Clear in its panel.
async function pressClear(page: Page, name: string): Promise<void> {
  await tileOf(page, name).click();
  const clear = panelOf(page, name).getByRole("button", { name: "Clear" });
  await expect(clear).toHaveAccessibleDescription(name);
  await clear.click();
  await expect(tileOf(page, name)).toHaveCount(0);
  await expect(closeButtons(page)).toHaveCount(0);
}

// Its bottom edge is above the other's top edge.
async function expectAbove(upper: Locator, lower: Locator): Promise<void> {
  const above = await boxOf(upper);
  expect((await boxOf(lower)).y).toBeGreaterThanOrEqual(above.y + above.height);
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`${PAGE_NAME} at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`a skill two saved jobs ask for opens under its tile with its bullet and both postings' lines, and leads to a job${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      storeBank();
      await seedAskingJob(OLDER, [SKILL, KEPT_SKILL]);
      await seedAskingJob(NEWER);
      await startSignedIn(page);

      await openFromMenu(page, viewport === PHONE);

      await expect(main(page)).toContainText(firstLine(2));
      await expect(tiles(page)).toHaveText([SKILL, KEPT_SKILL]);
      await expect(
        main(page).getByRole("region", { name: "Learn on the job" }),
      ).toHaveCount(0);
      const tile = tileOf(page, SKILL);
      await expect(tile).toHaveAccessibleName(
        `${SKILL}, 1 Critical, 1 Preferred`,
      );
      await expect(tile).toHaveAttribute("aria-expanded", "false");
      await expect(tile).not.toHaveAttribute("aria-controls");
      await expectNoSidewaysScroll(page, viewport.width);

      await tile.click();

      await expect(tile).toHaveAttribute("aria-expanded", "true");
      const panel = panelOf(page, SKILL);
      await expect(tile).toHaveAttribute(
        "aria-controls",
        (await panel.getAttribute("id")) ?? "no panel id",
      );
      await expect(panel).toContainText("Your closest bullet");
      await expect(panel.getByText(CLOSE_LINE)).toBeVisible();
      await expect(panel).toContainText("Jobs that ask for it");
      await expect(panel.getByRole("listitem")).toHaveText([
        new RegExp(
          `Critical${OLDER.title}, ${OLDER.company}${OLDER.postingLine}`,
        ),
        new RegExp(
          `Preferred${NEWER.title}, ${NEWER.company}${NEWER.postingLine}`,
        ),
      ]);
      await expectAbove(tile, panel);
      await expectAbove(panel, tileOf(page, KEPT_SKILL));
      const clear = await boxOf(panel.getByRole("button", { name: "Clear" }));
      const close = await boxOf(panel.getByRole("button", { name: "Close" }));
      expect(clear.x + clear.width).toBeLessThan(close.x);
      expect(clear.y).toBe(close.y);
      await expectNoSidewaysScroll(page, viewport.width);

      await panel.getByRole("link", { name: OLDER.title }).click();

      await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
      await expect(
        page.getByRole("heading", { name: OLDER.title }),
      ).toBeVisible();
    });

    test(`a cleared skill stays off, comes back with a later job alone and can be cleared until nothing is left${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      storeBank();
      await seedAskingJob(OLDER, [SKILL, KEPT_SKILL]);
      await seedAskingJob(NEWER);
      await startSignedIn(page);
      await openFromMenu(page, viewport === PHONE);
      await expect(tiles(page)).toHaveText([SKILL, KEPT_SKILL]);
      await expectNoSidewaysScroll(page, viewport.width);

      await pressClear(page, SKILL);

      await expect(tiles(page)).toHaveText([KEPT_SKILL]);
      await expect(page.locator(":focus")).toHaveText(firstLine(2));
      await expectNoSidewaysScroll(page, viewport.width);
      await page.reload();
      await expect(tiles(page)).toHaveText([KEPT_SKILL]);

      await seedAskingJob(LATER);
      await page.reload();

      await expect(tiles(page)).toHaveText([KEPT_SKILL, SKILL]);
      await expect(tileOf(page, SKILL)).toHaveAccessibleName(
        `${SKILL}, 1 Preferred`,
      );
      await expect(
        tileOf(page, SKILL).locator('[aria-hidden="true"]'),
      ).toHaveCount(1);
      await tileOf(page, SKILL).click();
      await expect(panelOf(page, SKILL).getByRole("listitem")).toHaveText([
        new RegExp(`${LATER.title}, ${LATER.company}${LATER.postingLine}`),
      ]);
      await tileOf(page, SKILL).click();
      await expectNoSidewaysScroll(page, viewport.width);

      await pressClear(page, SKILL);
      await expect(page.locator(":focus")).toHaveText(firstLine(3));
      await expectNoSidewaysScroll(page, viewport.width);
      await pressClear(page, KEPT_SKILL);

      await expect(page.locator(":focus")).toHaveText(
        "Nothing is missing on your resumes.",
      );
      await expect(main(page).getByRole("region")).toHaveCount(0);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe(`Clear on ${PAGE_NAME} at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("changes nothing from another site, or without a session, which leads to sign-in @smoke", async ({
    page,
  }) => {
    const countCleared = () =>
      withDatabase((database) => listClearedSkills(database).length);
    const press = () =>
      main(page).getByRole("button", { name: "Clear" }).click();
    const openSkill = async () => {
      await page.goto(PATH);
      await tileOf(page, SKILL).click();
    };
    storeBank();
    await seedAskingJob(NEWER);
    await startSignedIn(page);

    for (const [, origin] of OUTSIDE_REQUESTS) {
      await openSkill();
      await pressFromOrigin(page, origin, press);
      expect(countCleared()).toBe(0);
    }

    await openSkill();
    await forgetSession(page);
    await press();

    await expectSignInScreen(page);
    expect(countCleared()).toBe(0);
  });
});

test.describe(`${PAGE_NAME} with nothing to show at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("says no resume is built, and opens behind sign-in only @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);

    await page.goto(PATH);

    await expect(main(page).getByText("No resumes built yet.")).toBeVisible();

    await forgetSession(page);
    await page.goto(PATH);

    await expectSignInScreen(page);
  });
});

test.describe(`the tiles of ${PAGE_NAME} at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("keep one panel open, close on a second press and take the focus back on Close", async ({
    page,
  }) => {
    storeBank();
    await seedAskingJob(NEWER, [SKILL, KEPT_SKILL]);
    await startSignedIn(page);
    await page.goto(PATH);
    const [first, second] = [tileOf(page, SKILL), tileOf(page, KEPT_SKILL)];

    await first.click();
    await expect(panelOf(page, SKILL)).toBeVisible();
    await second.click();

    await expect(closeButtons(page)).toHaveCount(1);
    await expect(panelOf(page, KEPT_SKILL)).toBeVisible();
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(second).toHaveAttribute("aria-expanded", "true");

    await closeButtons(page).click();

    await expect(closeButtons(page)).toHaveCount(0);
    await expect(second).toBeFocused();
    await expect(second).toHaveAttribute("aria-expanded", "false");

    await first.click();
    await expect(panelOf(page, SKILL)).toBeVisible();
    await first.click();

    await expect(closeButtons(page)).toHaveCount(0);
    await expect(first).toHaveAttribute("aria-expanded", "false");
  });

  test("open a panel for each name, whatever its signs, and a name in the address opens none", async ({
    page,
  }) => {
    const names = ["CI/CD", "C++", "C#", "R&D tooling", "Ruby on Rails"];
    storeBank();
    await seedAskingJob(NEWER, names);
    await startSignedIn(page);
    await page.goto(PATH);

    for (const name of names) {
      await tiles(page).getByText(name, { exact: true }).click();
      await expect(main(page).getByRole("heading", { level: 3 })).toHaveText(
        name,
      );
      await closeButtons(page).click();
    }

    for (const name of [names[0], "Erlang"]) {
      await page.goto(`${PATH}?skill=${encodeURIComponent(name)}`);

      await expect(tiles(page)).toHaveCount(names.length);
      await expect(closeButtons(page)).toHaveCount(0);
    }
  });

  test("have dots 10px across, as the key and the panel do, and a resume's notes 6px", async ({
    page,
  }) => {
    const dotsIn = (within: Locator) => within.locator('[aria-hidden="true"]');
    const expectAcross = async (dots: Locator, pixels: number) => {
      for (const dot of await dots.all()) {
        const { width, height } = await boxOf(dot);
        expect([width, height]).toEqual([pixels, pixels]);
      }
    };
    storeBank();
    const postingId = await seedAskingJob(OLDER);
    await seedAskingJob(NEWER);
    await startSignedIn(page);
    await page.goto(PATH);

    const inTile = dotsIn(tileOf(page, SKILL));
    await expect(inTile).toHaveCount(2);
    await expectAcross(inTile, 10);
    const inKey = dotsIn(main(page).getByRole("list"));
    await expect(inKey).toHaveCount(6);
    await expectAcross(inKey, 10);

    await tileOf(page, SKILL).click();
    const inPanel = dotsIn(panelOf(page, SKILL));
    await expect(inPanel).toHaveCount(2);
    await expectAcross(inPanel, 10);

    await page.goto(
      `/jobs/${String(postingId)}?tab=resume&open=resume&notes=on`,
    );
    const onResume = dotsIn(
      main(page).getByRole("button").filter({ hasText: CLOSE_LINE }),
    );
    await expect(onResume).toHaveCount(1);
    await expectAcross(onResume, 6);
  });
});
