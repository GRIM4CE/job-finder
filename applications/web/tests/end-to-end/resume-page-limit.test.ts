import { expect, type Page } from "@playwright/test";
import { RESUME_FAILURE_REASONS } from "@job-finder/database/resume-queries";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { sheetOf } from "@job-finder/resume-building/resume-sheet";
import { storeBank } from "./card-tags-screen.ts";
import {
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import {
  addResume,
  buildByWorker,
  DESCRIPTION,
  downloadedFile,
  savedJobIdOf,
  unspaced,
} from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";

const PAGE_LIMIT = 2;
const DETAIL =
  " The work went out in small steps, with notes for the people who would look after it next, and each step was checked with them before the next one began.";
// How many times a bullet says it. At the longer length it takes about ten
// lines of the page; at the shorter, seven bullets still fit two pages.
const LONG_DETAIL_TIMES = 6;
const SHORT_DETAIL_TIMES = 4;
// The fake read asks for React, TypeScript and GraphQL by name, and the fake
// grader knows the words of the last three.
const BULLETS = detailedBullets(
  [
    ["Built the editor in React.", "React"],
    ["Built the lists.", "React"],
    ["Built the menus.", "React"],
    ["Typed the shared client in TypeScript.", "TypeScript"],
    ["Built the tabs.", "React"],
    ["Built the search.", "React"],
    ["Served the map data over GraphQL.", "GraphQL"],
    ["Created the design system the reports are built on.", "Figma"],
    ["Led a team of four on the booking screens.", "Figma"],
    ["Kept the end-to-end suite green through each release.", "Figma"],
  ],
  LONG_DETAIL_TIMES,
);
const JOB_BULLETS = 3;

// A first line with the technology it is tagged with, made long by the detail.
function detailedBullets(
  rows: readonly (readonly [string, string])[],
  times: number,
) {
  return rows.map(([start, technology], index) => ({
    id: `bullet-${String(index)}`,
    year: 2024,
    text: `${start}${DETAIL.repeat(times)}`,
    technology: [technology],
    skills: [],
    canLead: false,
  }));
}

function jobOf(name: string, startDate: string, bullets: typeof BULLETS) {
  return {
    id: name,
    name: `The ${name} company`,
    position: "Engineer",
    startDate,
    "x-bullets": bullets,
  };
}

function bankBodyOf(
  work: ReturnType<typeof jobOf>[],
  projects: readonly object[] = [],
): string {
  return JSON.stringify({
    meta: { version: "1.0.0", lastModified: "2026-11-02" },
    basics: {
      name: "Sample Person",
      location: { city: "Springfield", region: "IL", countryCode: "US" },
    },
    work,
    projects,
    "x-summaries": [],
    skills: [],
    education: [],
  });
}

// Two latest jobs of three bullets each, and a project for each other one.
const BANK = bankBodyOf(
  [
    jobOf("latest", "2022-03", BULLETS.slice(0, JOB_BULLETS)),
    jobOf("previous", "2018-01", BULLETS.slice(JOB_BULLETS, 2 * JOB_BULLETS)),
  ],
  BULLETS.slice(2 * JOB_BULLETS).map((bullet) => ({
    name: `Project ${bullet.id}`,
    "x-bullets": [bullet],
  })),
);

// The latest job has a line for each of three asks, and a fourth that proves one
// of them again. The previous job has three, so nothing else is off the page.
const FOURTH_LINE = "Built the sharing screens in React.";
const SHORT_BULLETS = detailedBullets(
  [
    ["Built the editor in React.", "React"],
    ["Typed the shared client in TypeScript.", "TypeScript"],
    ["Served the map data over GraphQL.", "GraphQL"],
    [FOURTH_LINE, "React"],
    ["Built the lists.", "React"],
    ["Built the menus.", "React"],
    ["Built the tabs.", "React"],
  ],
  SHORT_DETAIL_TIMES,
);
const SHORT_LATEST_BULLETS = 4;
const BANK_WITH_ROOM = bankBodyOf([
  jobOf("latest", "2022-03", SHORT_BULLETS.slice(0, SHORT_LATEST_BULLETS)),
  jobOf("previous", "2018-01", SHORT_BULLETS.slice(SHORT_LATEST_BULLETS)),
]);

// The pages of a sheet that holds every bullet of the bank, which the full pick
// does.
async function pagesOfEveryBullet(): Promise<number> {
  const lines = BULLETS.map(({ text }, bankBulletId) => ({
    bankBulletId,
    text,
  }));
  const content = {
    jobs: [{ heading: "Engineer", dates: null, lines }],
    projects: [],
  };
  const result = await makeResumePdf({
    sheet: sheetOf(content, undefined),
    createdAt: new Date().toISOString(),
  });
  return result.kind === "made" ? result.pageCount : 0;
}

function expectWordsIn(
  { lines }: Awaited<ReturnType<typeof readPdfLines>>,
  bullets: readonly string[],
): void {
  const words = unspaced(lines.map(({ text }) => text).join(""));
  for (const bullet of bullets) {
    expect(words).toContain(unspaced(bullet));
  }
}

test("a resume too long for two pages is cut to two, and the PDF holds the screen's bullets @smoke", async ({
  page,
}) => {
  seedProfileVersion();
  storeBank(BANK);
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  await openJob(page, id, "?tab=resume");
  const card = resumeCard(page);

  const file = await downloadedFile(page);
  const pdf = await readPdfLines(new Uint8Array(file));
  const bullets = await card.getByRole("listitem").allInnerTexts();

  expect(await pagesOfEveryBullet()).toBeGreaterThan(PAGE_LIMIT);
  expect(pdf.pageCount).toBe(PAGE_LIMIT);
  expect(bullets.length).toBeGreaterThan(0);
  expect(bullets.length).toBeLessThan(BULLETS.length);
  expectWordsIn(pdf, bullets);
});

test("a resume with room holds a fourth bullet at its latest job, and its PDF holds the screen's bullets on two pages @smoke", async ({
  page,
}) => {
  seedProfileVersion();
  storeBank(BANK_WITH_ROOM);
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  await openJob(page, id, "?tab=resume");
  const card = resumeCard(page);

  const file = await downloadedFile(page);
  const pdf = await readPdfLines(new Uint8Array(file));
  const latest = card.getByRole("list").filter({ hasText: FOURTH_LINE });
  const bullets = await card.getByRole("listitem").allInnerTexts();

  await expect(latest.getByRole("listitem")).toHaveCount(SHORT_LATEST_BULLETS);
  expect(bullets).toHaveLength(SHORT_BULLETS.length);
  expect(pdf.pageCount).toBe(PAGE_LIMIT);
  expectWordsIn(pdf, bullets);
});

// Two bullets of the latest job that name each other. The one that proves less
// is first in the file and has a number, so only what they prove tells them apart.
const PROVES_ONE_LINE = "Typed 40 screens in TypeScript.";
const PROVES_TWO_LINE = "Built the editor in React with TypeScript.";
const OTHER_LINE = "Served the map data over GraphQL.";

function pairedBulletOf(
  id: string,
  text: string,
  technology: string[],
  notWith: string[] = [],
) {
  return {
    id,
    year: 2024,
    text,
    technology,
    skills: [],
    canLead: false,
    notWith,
  };
}

const BANK_WITH_A_PAIR = bankBodyOf([
  jobOf("latest", "2022-03", [
    pairedBulletOf("one", PROVES_ONE_LINE, ["TypeScript"], ["two"]),
    pairedBulletOf("two", PROVES_TWO_LINE, ["React", "TypeScript"], ["one"]),
  ]),
  jobOf("previous", "2018-01", [
    pairedBulletOf("other", OTHER_LINE, ["GraphQL"]),
  ]),
]);

test("of two bullets that name each other, the resume and its PDF hold only the one that proves more @smoke", async ({
  page,
}) => {
  seedProfileVersion();
  storeBank(BANK_WITH_A_PAIR);
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  await openJob(page, id, "?tab=resume");

  await expect(resumeCard(page).getByRole("listitem")).toHaveText([
    PROVES_TWO_LINE,
    OTHER_LINE,
  ]);
  const file = await downloadedFile(page);
  const pdf = await readPdfLines(new Uint8Array(file));
  const words = unspaced(pdf.lines.map(({ text }) => text).join(""));

  expectWordsIn(pdf, [PROVES_TWO_LINE, OTHER_LINE]);
  expect(words).not.toContain(unspaced(PROVES_ONE_LINE));
});

const FAILED_REASON = RESUME_FAILURE_REASONS.tooManyPages(4);
const SKIPPED_REASON = "The model budget is used up for now.";
const BLACK = "rgb(32, 38, 43)";
const RED = "rgb(165, 40, 0)";
// 24rem, 6px and 1.25rem.
const REASON_WIDTH = 384;
const TITLE_GAP = 6;
const BUTTON_GAP = 20;

type Message = {
  readonly title: string;
  readonly reason: string;
  readonly button: string;
  readonly color: string;
};

async function expectMessage(
  page: Page,
  { title, reason, button, color }: Message,
): Promise<void> {
  const card = resumeCard(page);
  const titleLine = card.getByText(title, { exact: true });
  const reasonLine = card.getByText(reason, { exact: true });

  await expect(titleLine).toHaveCSS("font-size", "18px");
  await expect(titleLine).toHaveCSS("font-weight", "600");
  await expect(titleLine).toHaveCSS("color", color);
  await expect(reasonLine).toHaveCSS("font-size", "14px");
  const titleBox = await boxOf(titleLine);
  const reasonBox = await boxOf(reasonLine);
  const buttonBox = await boxOf(card.getByRole("button", { name: button }));
  expect(reasonBox.width).toBeLessThanOrEqual(REASON_WIDTH);
  expect(reasonBox.y - (titleBox.y + titleBox.height)).toBeCloseTo(
    TITLE_GAP,
    0,
  );
  expect(buttonBox.y - (reasonBox.y + reasonBox.height)).toBeCloseTo(
    BUTTON_GAP,
    0,
  );
  await expectNoSidewaysScroll(page, page.viewportSize()?.width ?? 0);
}

// A saved job whose newest build is this one.
async function addStoppedBuild(
  postingId: number,
  build: { state: "failed" | "over_budget"; lastError?: string },
): Promise<void> {
  await withDatabaseWhile(async (database) => {
    const savedJobId = savedJobIdOf(database, postingId);
    await addResume(database, { ...build, savedJobId });
  });
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`a build that stopped at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("shows its title, its reason and its button, each at its size", async ({
      page,
    }) => {
      storeBank();
      const { id } = seedFullJob();
      await addStoppedBuild(id, { state: "failed", lastError: FAILED_REASON });
      await openJob(page, id, "?tab=resume");

      await expectMessage(page, {
        title: "The resume could not be built",
        reason: FAILED_REASON,
        button: "Rebuild",
        color: RED,
      });

      await addStoppedBuild(id, { state: "over_budget" });
      await page.reload();

      await expectMessage(page, {
        title: "Resume skipped",
        reason: SKIPPED_REASON,
        button: "Build anyway",
        color: BLACK,
      });
    });
  });
}
