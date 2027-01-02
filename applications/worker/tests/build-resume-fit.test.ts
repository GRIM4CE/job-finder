// The Fit step of a build, with a PDF step that counts pages from
// the sheet's bullets.
import { fakePostingRead } from "@job-finder/anthropic-client/fake-claude-client";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import {
  findResumeLayout,
  type ResumeLayout,
} from "@job-finder/database/resume-layout-queries";
import { findResumePdf } from "@job-finder/database/resume-pdf-queries";
import {
  BUILD_RESUME_TASK_KIND,
  findShownResume,
} from "@job-finder/database/resume-queries";
import { findTopGaps } from "@job-finder/database/top-gap-queries";
import { savePosting } from "@job-finder/database/save-posting";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  type ResumeSheet,
  sheetOf,
} from "@job-finder/resume-building/resume-sheet";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createBuildResume } from "../build-resume-handler.ts";
import { createReadSavedPosting } from "../read-saved-posting-handler.ts";
import type { MakeResumePdf } from "../resume-pdf-step.ts";
import { claudeAnswer, claudeStub, NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  addPassed,
  addProfileAndBank,
  drainThroughRetries,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { resumeOf, statusOf } from "./resume-job-state.ts";

// The read asks for React and TypeScript, both Required, and GraphQL, which is
// Preferred.
const DESCRIPTION = [
  TYPED_TEXT,
  "Build new screens in React with TypeScript.",
  "Familiarity with GraphQL.",
].join("\n");
const ASKED = new Set(["React", "TypeScript", "GraphQL"]);

const REACT_LINE = "Built the forms in React.";
const TYPESCRIPT_LINE = "Typed the client in TypeScript.";
const GRAPHQL_LINE = "Served the data over GraphQL.";
const SOFT_LINES = [
  "Built the lists.",
  "Built the menus.",
  "Built the tabs.",
] as const;
// The whole pick, which is all there is in the bank.
const ALL_LINES = [REACT_LINE, TYPESCRIPT_LINE, GRAPHQL_LINE, ...SOFT_LINES];

function bulletOf(id: string, text: string, technology: string) {
  return {
    id,
    year: 2024,
    text,
    technology: [technology],
    skills: [],
    canLead: false,
  };
}

function jobOf(id: string, startDate: string, bullets: object[]) {
  return {
    id,
    name: `The ${id} company`,
    position: "Engineer",
    startDate,
    "x-bullets": bullets,
  };
}

const BANK = {
  meta: { version: "1.1.0", lastModified: "2026-11-02" },
  basics: {
    name: "Sample Person",
    location: { city: "Springfield", region: "IL", countryCode: "US" },
  },
  work: [
    jobOf("latest", "2022-01", [
      bulletOf("react", REACT_LINE, "React"),
      bulletOf("lists", SOFT_LINES[0], "React"),
      bulletOf("menus", SOFT_LINES[1], "React"),
    ]),
    jobOf("previous", "2018-01", [
      bulletOf("typescript", TYPESCRIPT_LINE, "TypeScript"),
      bulletOf("tabs", SOFT_LINES[2], "React"),
    ]),
  ],
  projects: [
    {
      name: "Trail Map",
      "x-bullets": [bulletOf("graphql", GRAPHQL_LINE, "GraphQL")],
    },
  ],
  "x-summaries": [] as object[],
  skills: [] as object[],
  education: [],
};

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

// The pick takes one line for each ask and no other: the latest job has its
// three, the previous one has a line that only comes close, and three more that
// prove an ask stay off the page.
const BOTH_LINE = "Drew the map in React and TypeScript.";
const LATEST_EXTRA_LINES = [
  "Built the panels in React.",
  "Built the charts in React.",
] as const;
const OLDER_LINE = "Typed the forms in TypeScript.";
const PICKED_LINES = [REACT_LINE, TYPESCRIPT_LINE, GRAPHQL_LINE, SOFT_LINES[0]];

const FILL_BANK = {
  ...BANK,
  work: [
    jobOf("latest", "2022-01", [
      bulletOf("react", REACT_LINE, "React"),
      bulletOf("typescript", TYPESCRIPT_LINE, "TypeScript"),
      bulletOf("graphql", GRAPHQL_LINE, "GraphQL"),
      bulletOf("panels", LATEST_EXTRA_LINES[0], "React"),
      bulletOf("charts", LATEST_EXTRA_LINES[1], "React"),
    ]),
    jobOf("previous", "2018-01", [bulletOf("lists", SOFT_LINES[0], "React")]),
    jobOf("older", "2014-01", [bulletOf("forms", OLDER_LINE, "TypeScript")]),
  ],
  projects: [
    {
      name: "Trail Map",
      "x-bullets": [
        {
          ...bulletOf("both", BOTH_LINE, "React"),
          technology: ["React", "TypeScript", "Storybook"],
        },
      ],
    },
  ],
  skills: [{ name: "Tools", keywords: ["Storybook"] }],
};

function save(bank: typeof BANK = BANK) {
  addProfileAndBank(database);
  addBankVersionIfNewer(database, {
    fileVersion: bank.meta.version,
    fileModifiedAt: bank.meta.lastModified,
    pulledAt: NOW.toISOString(),
    body: JSON.stringify(bank),
  });
  const postingId = addPassed(database, { description: DESCRIPTION });
  const saved = savePosting(database, postingId, NOW);
  if (saved === undefined) {
    throw new Error("the posting was not saved");
  }
  return saved;
}

// A read with these three asks alone, so that a resume can prove every
// must-have.
function handlersWith(makeResumePdf: MakeResumePdf) {
  const read = fakePostingRead(`Company: Harbor\n\n${DESCRIPTION}`, "save");
  const asks = read.asks.filter(({ name }) => ASKED.has(name));
  const claude = claudeStub(claudeAnswer({ ...read, asks }));
  return {
    ...models.handlers,
    read_saved_posting: createReadSavedPosting({
      ...models.dependencies,
      createClaudeClient: claude.createClaudeClient,
    }),
    [BUILD_RESUME_TASK_KIND]: createBuildResume({
      ...models.dependencies,
      makeResumePdf,
    }),
  };
}

function bulletsOn({ sections }: ResumeSheet): string[] {
  return sections.flatMap((section) =>
    section.kind === "entries"
      ? section.entries.flatMap(({ lines }) => lines.map(({ text }) => text))
      : [],
  );
}

// A "layout" that says which lines its pass was given.
function layoutOf(lines: readonly string[]): ResumeLayout {
  return { sections: [{ kind: "paragraphs", paragraphs: [lines] }] };
}

// Makes a "PDF" of the sheet's bullets, on as many pages as they are said to
// take.
function makingPages(pagesOf: (lines: readonly string[]) => number) {
  return vi.fn<MakeResumePdf>(({ sheet }) => {
    const lines = bulletsOn(sheet);
    return Promise.resolve({
      kind: "made",
      pdf: new TextEncoder().encode(lines.join("\n")),
      pageCount: pagesOf(lines),
      layout: layoutOf(lines),
      topThirdLines: 0,
    });
  });
}

function countingPages(pagesOf: (bulletCount: number) => number) {
  return makingPages((lines) => pagesOf(lines.length));
}

// The bullets of each pass, as a count.
function passesOf(make: ReturnType<typeof countingPages>): number[] {
  return make.mock.calls.map(([{ sheet }]) => bulletsOn(sheet).length);
}

async function build(make: MakeResumePdf, bank?: typeof BANK) {
  const job = save(bank);
  await drainThroughRetries(database, handlersWith(make));
  return job;
}

// The stored resume: its row, its sheet's bullets, its PDF's and its rows.
async function builtBy(make: MakeResumePdf, bank?: typeof BANK) {
  const job = await build(make, bank);
  const built = findShownResume(database, job.id)?.built;
  if (built === undefined) {
    throw new Error("nothing was built");
  }
  const pdf = new TextDecoder().decode(findResumePdf(database, built.id));
  const rowKeys = (placement: string) => [
    ...new Set(
      built.bullets
        .filter((row) => row.placement === placement)
        .map((row) => row.bullet_key)
        .toSorted(),
    ),
  ];
  return {
    content: built.content,
    pageCount: built.page_count,
    grade: built.grade,
    coverage: built.asks
      .map((ask) => `${ask.name}: ${ask.coverage}`)
      .toSorted(),
    lines: bulletsOn(sheetOf(built.content, undefined)),
    pdfLines: pdf.split("\n"),
    layout: findResumeLayout(database, built.id),
    gaps: findTopGaps(database, built.id).map(
      (gap) => `${gap.kind} ${gap.name ?? ""} ${gap.bullet_key ?? ""}`,
    ),
    onPage: rowKeys("page"),
    missed: rowKeys("missed"),
  };
}

test("a build whose full pick fits two pages cuts nothing and makes the PDF once", async () => {
  const make = countingPages(() => 2);

  const built = await builtBy(make);

  expect(passesOf(make)).toEqual([ALL_LINES.length]);
  expect(built.pageCount).toBe(2);
  expect(built.lines.toSorted()).toEqual(ALL_LINES.toSorted());
  expect(built.grade).toBe("A");
});

test("a build whose full pick needs three pages is cut to two, and stores the last pick", async () => {
  const make = countingPages((count) => (count > 2 ? 3 : 2));

  const built = await builtBy(make);

  expect(passesOf(make)).toEqual([6, 5, 4, 3, 2]);
  expect(built.pageCount).toBe(2);
  expect(built.lines).toEqual([REACT_LINE, TYPESCRIPT_LINE]);
  expect(built.pdfLines).toEqual(built.lines);
  expect(built.onPage).toEqual(["react", "typescript"]);
  // The best bullet off the page for React, and the one for GraphQL.
  expect(built.missed).toEqual(["graphql", "lists"]);
  expect(built.coverage).toEqual([
    "GraphQL: none",
    "React: proven",
    "TypeScript: proven",
  ]);
  // A with GraphQL proven, as the full pick had it.
  expect(built.grade).toBe("B");
});

test("a build that was cut keeps the layout of the pass whose PDF it stored", async () => {
  const make = countingPages((count) => (count > 2 ? 3 : 2));

  const built = await builtBy(make);

  expect(passesOf(make)).toEqual([6, 5, 4, 3, 2]);
  // No line is counted in the top third, so both must-haves are lower.
  const lower = [expect.any(Number), expect.any(Number)] as number[];
  expect(built.layout).toEqual({
    ...layoutOf(built.pdfLines),
    topThird: { held: [], lower },
  });
});

test("a build that still needs three pages when no bullet may be cut holds every bullet that fits three", async () => {
  const make = countingPages((count) => (count > 4 ? 4 : 3));

  const built = await builtBy(make);

  // Two more could be cut, so those passes say what must stay needs.
  expect(passesOf(make)).toEqual([6, 5, 4, 3, 2]);
  expect(built.pageCount).toBe(3);
  expect(built.lines.toSorted()).toEqual(
    [REACT_LINE, SOFT_LINES[0], TYPESCRIPT_LINE, GRAPHQL_LINE].toSorted(),
  );
  expect(built.pdfLines).toEqual(built.lines);
  expect(built.onPage).toEqual(["graphql", "lists", "react", "typescript"]);
});

async function failureWith(pages: number) {
  const make = countingPages(() => pages);
  const job = await build(make);
  return { job, make, resume: resumeOf(database, job.id) };
}

test("a build that needs four pages when no bullet may be cut fails, with no PDF and no second try", async () => {
  const { job, make, resume } = await failureWith(4);

  expect(resume).toMatchObject({
    state: "failed",
    last_error:
      "Its must-have bullets need four pages, and the limit is three.",
    page_count: null,
  });
  expect(findResumePdf(database, resume?.id ?? 0)).toBeUndefined();
  expect(passesOf(make)).toEqual([6, 5, 4, 3, 2]);
  expect(statusOf(database, job.id)).toBe("saved");
  expect(
    database
      .prepare("SELECT COUNT(*) AS total FROM task WHERE kind = ?")
      .get(BUILD_RESUME_TASK_KIND),
  ).toEqual({ total: 1 });
});

test.each([
  [5, "five"],
  [10, "10"],
])("the reason for %d pages says %s", async (pages, written) => {
  const { resume } = await failureWith(pages);

  expect(resume?.last_error).toBe(
    `Its must-have bullets need ${written} pages, and the limit is three.`,
  );
});

test("a PDF step that stops on a later pass ends the build with its reason", async () => {
  const make = countingPages(() => 3).mockResolvedValueOnce({
    kind: "made",
    pdf: new Uint8Array(),
    pageCount: 3,
    layout: layoutOf([]),
    topThirdLines: 0,
  });
  make.mockResolvedValueOnce({
    kind: "stopped",
    stop: { reason: "missing_font" },
  });

  const job = await build(make);

  expect(make).toHaveBeenCalledTimes(2);
  expect(resumeOf(database, job.id)).toMatchObject({
    state: "failed",
    last_error: "A font for the PDF is missing.",
    page_count: null,
  });
});

// The lines of each pass's PDF.
function pdfsOf(make: ReturnType<typeof countingPages>): string[][] {
  return make.mock.calls.map(([{ sheet }]) => bulletsOn(sheet).toSorted());
}

const EXTRA_LINES = [BOTH_LINE, ...LATEST_EXTRA_LINES, OLDER_LINE];

test("a build with room adds each bullet that proves an ask, however many a job then holds", async () => {
  const make = countingPages(() => 2);

  const built = await builtBy(make, FILL_BANK);

  expect(passesOf(make)).toEqual([4, 5, 6, 7, 8]);
  expect(built.lines.toSorted()).toEqual(
    [...PICKED_LINES, ...EXTRA_LINES].toSorted(),
  );
  expect(built.pdfLines.toSorted()).toEqual(built.lines.toSorted());
  expect(built.pageCount).toBe(2);
  expect(built.content.jobs[0].lines).toHaveLength(5);
  // An older job and a project come on the page with their added bullet.
  expect(built.content.jobs.map(({ company }) => company)).toEqual([
    "The latest company",
    "The previous company",
    "The older company",
  ]);
  expect(built.content.earlierRoles).toEqual([]);
  expect(built.content.projects.map(({ heading }) => heading)).toEqual([
    "Trail Map",
  ]);
  expect(built.content.skillGroups).toEqual([
    { name: "Tools", skills: ["Storybook"] },
  ]);
  expect(built.onPage).toEqual([
    "both",
    "charts",
    "forms",
    "graphql",
    "lists",
    "panels",
    "react",
    "typescript",
  ]);
  expect(built.missed).toEqual([]);
});

test.each([
  ["the first tried", BOTH_LINE, [4, 5, 5, 6, 7]],
  ["the last tried", OLDER_LINE, [4, 5, 6, 7, 8]],
])(
  "a bullet that would start a third page is left off and the others are added: %s",
  async (_case, tooLong, passes) => {
    const make = makingPages((lines) => (lines.includes(tooLong) ? 3 : 2));

    const built = await builtBy(make, FILL_BANK);

    // Each is tried once.
    expect(passesOf(make)).toEqual(passes);
    const stays = EXTRA_LINES.filter((line) => line !== tooLong);
    expect(built.lines.toSorted()).toEqual(
      [...PICKED_LINES, ...stays].toSorted(),
    );
    expect(built.pdfLines.toSorted()).toEqual(built.lines.toSorted());
    expect(built.pageCount).toBe(2);
  },
);

test("a build that had to cut adds nothing, and makes only the PDFs of its cuts", async () => {
  // Three pages for more than three lines, so there is room again after a cut.
  const make = countingPages((count) => (count > 3 ? 3 : 2));

  const built = await builtBy(make, FILL_BANK);

  const afterOneCut = [REACT_LINE, TYPESCRIPT_LINE, SOFT_LINES[0]].toSorted();
  expect(pdfsOf(make)).toEqual([PICKED_LINES.toSorted(), afterOneCut]);
  expect(built.lines.toSorted()).toEqual(afterOneCut);
});

test("a PDF that stops while the resume is being filled ends the build with its reason", async () => {
  const make = countingPages(() => 2)
    .mockResolvedValueOnce({
      kind: "made",
      pdf: new Uint8Array(),
      pageCount: 2,
      layout: layoutOf([]),
      topThirdLines: 0,
    })
    .mockResolvedValueOnce({
      kind: "stopped",
      stop: { reason: "missing_font" },
    });

  const job = await build(make, FILL_BANK);

  expect(make).toHaveBeenCalledTimes(2);
  expect(resumeOf(database, job.id)).toMatchObject({
    state: "failed",
    last_error: "A font for the PDF is missing.",
    page_count: null,
  });
});

// A result line on the first bullet to be cut, and one on a bullet that stays.
const RESULT_BANK = {
  ...BANK,
  "x-summaries": ["menus", "react"].map((id) => ({
    id: `proof-${id}`,
    kind: "proof",
    groups: [],
    text: `The ${id} result.`,
    bulletIds: [id],
  })),
};

function resultLinesOn({ sections }: ResumeSheet): readonly string[] {
  return sections.flatMap((section) =>
    section.kind === "paragraphs" ? (section.bullets ?? []) : [],
  );
}

test("a result line stays when the fit cuts the bullet it stands on", async () => {
  const make = countingPages((count) => (count > 2 ? 3 : 2));

  const built = await builtBy(make, RESULT_BANK);

  const lines = ["The react result.", "The menus result."];
  const [[{ sheet: uncut }]] = make.mock.calls;
  expect(resultLinesOn(uncut)).toEqual(lines);
  expect(built.lines).toEqual([REACT_LINE, TYPESCRIPT_LINE]);
  expect(built.content.summary?.top?.results).toEqual([
    { id: "proof-react", text: "The react result." },
    { id: "proof-menus", text: "The menus result." },
  ]);
  expect(resultLinesOn(sheetOf(built.content, undefined))).toEqual(lines);
});

// "panels" may lead, so it stands first of the two lines that prove React. It is
// the older, and so the first of them to be cut.
const LEADING_BANK = {
  ...BANK,
  work: [
    jobOf("latest", "2022-01", [
      bulletOf("react", REACT_LINE, "React"),
      {
        ...bulletOf("panels", LATEST_EXTRA_LINES[0], "React"),
        year: 2022,
        canLead: true,
      },
    ]),
    jobOf("previous", "2018-01", [
      bulletOf("typescript", TYPESCRIPT_LINE, "TypeScript"),
    ]),
  ],
  projects: [],
};

test.each([
  ["a page that keeps both", 3, ["panels", "react", "typescript"], "panels"],
  ["a page the cut took one off", 2, ["react", "typescript"], "react"],
])(
  "the missing pieces are those of the pick that is kept: %s",
  async (_case, mostLines, onPage, named) => {
    const make = countingPages((count) => (count > mostLines ? 3 : 2));

    const built = await builtBy(make, LEADING_BANK);

    expect(built.onPage).toEqual(onPage);
    expect(built.gaps).toEqual([
      `no_result_line React ${named}`,
      "no_result_line TypeScript typescript",
      "few_result_lines  ",
    ]);
  },
);

// The bank with the first bullet naming the second as one it may not share a
// page with.
function barring(
  bank: typeof BANK,
  first: string,
  second: string,
): typeof BANK {
  const named = `"id":"${first}",`;
  const body = JSON.stringify(bank);
  return JSON.parse(
    body.replace(named, `${named}"notWith":["${second}"],`),
  ) as typeof BANK;
}

test("a build that took a bullet off for its pair still fills two pages, and counts it off the page", async () => {
  const make = countingPages(() => 2);

  const built = await builtBy(make, barring(FILL_BANK, "graphql", "react"));

  const stay = PICKED_LINES.filter((line) => line !== GRAPHQL_LINE);
  expect(passesOf(make)).toEqual([3, 4, 5, 6, 7]);
  expect(built.lines.toSorted()).toEqual([...stay, ...EXTRA_LINES].toSorted());
  expect(built.pdfLines.toSorted()).toEqual(built.lines.toSorted());
  expect(built.missed).toEqual(["graphql"]);
  expect(built.coverage).toEqual([
    "GraphQL: none",
    "React: proven",
    "TypeScript: proven",
  ]);
  expect(built.grade).toBe("B");
});

const [PANELS_LINE, CHARTS_LINE] = LATEST_EXTRA_LINES;

test.each([
  // "panels" is paired with a picked bullet, and "forms" with "charts", which
  // is tried before it.
  ["its partner was added", "", [BOTH_LINE, CHARTS_LINE], [4, 5, 6]],
  [
    "its partner did not fit",
    CHARTS_LINE,
    [BOTH_LINE, OLDER_LINE],
    [4, 5, 6, 6],
  ],
])(
  "the fill never adds a bullet whose pair is on the page: %s",
  async (_case, tooLong, added, passes) => {
    const make = makingPages((lines) => (lines.includes(tooLong) ? 3 : 2));
    const paired = barring(FILL_BANK, "panels", "react");

    const built = await builtBy(make, barring(paired, "forms", "charts"));

    expect(passesOf(make)).toEqual(passes);
    expect(built.lines.toSorted()).toEqual(
      [...PICKED_LINES, ...added].toSorted(),
    );
    expect(built.lines).not.toContain(PANELS_LINE);
  },
);
