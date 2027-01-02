// Guards PICKING_RULES_VERSION: one fixed, invented input is built
// as a build does it, and what it gives is compared with what is stored here.
import { createHash } from "node:crypto";
import type {
  AskRow,
  PostingRead,
} from "@job-finder/database/deep-read-queries";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  bulletsOf,
  readResumeBank,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { PICKING_RULES_VERSION } from "@job-finder/resume-building/build-fingerprint";
import type { PickGrade } from "@job-finder/resume-building/grade-bullets";
import type { PickInput } from "@job-finder/resume-building/pick-bullets";
import { expect, test } from "vitest";
import { pickedEndOf } from "../build-resume-handler.ts";
import { fittedEndOf } from "../resume-pdf-step.ts";

const STORED = {
  version: 12,
  sha256: "27534298ec4defc0148d592c312dad98881dbb600986561ec1090a718c35c45f",
};
const CHANGED =
  "A build's result changed. Raise PICKING_RULES_VERSION and store the new value here.";

const NOW = new Date("2026-12-10T12:00:00.000Z");
// Enough asks that their bullets do not fit two pages, so that some are cut.
const TOOL_COUNT = 14;
const CRITICAL_COUNT = 4;
const REQUIRED_COUNT = 6;
const JOB_COUNT = 4;
// It draws the PDF once for each cut, each time in a child process.
const BUILD_TIMEOUT_MILLISECONDS = 20_000;

const toolName = (number: number) => `Toolkit${String(number)}`;

function bulletOf(
  id: string,
  year: number,
  text: string,
  technology: string[],
) {
  return { id, year, text, technology, skills: [], canLead: false };
}

function toolBullet(number: number) {
  const tool = toolName(number);
  return bulletOf(
    `tool-${String(number)}`,
    2018 + (number % 7),
    `Rebuilt the ordering screens of an invented bakery with ${tool}, so that ${String(number * 3)} shops could take an order at the counter, change it later in the day and print one list for the ovens each morning without calling the office.`,
    [tool],
  );
}

// The bullets that brackets, the swap, the pair and the grades act on.
const SPECIAL_BULLETS = [
  bulletOf(
    "brackets",
    2024,
    "Built the shared forms [in React] with [React | Vue] components [and Sass].",
    ["React", "Vue", "Sass"],
  ),
  bulletOf("swapped", 2024, "Moved the services to K8s.", ["K8s"]),
  bulletOf("paired", 2023, "Tuned the slowest Postgres reports.", ["Postgres"]),
  bulletOf("mentoring", 2022, "Mentored two new engineers each year.", []),
];

function jobOf(number: number) {
  const own = Array.from({ length: TOOL_COUNT }, (_, index) => index + 1)
    .filter((tool) => tool % JOB_COUNT === number)
    .map(toolBullet);
  return {
    id: `job-${String(number)}`,
    name: `Invented Company ${String(number)}`,
    position: "Engineer",
    location: "Springfield, IL",
    startDate: `${String(2023 - number * 2)}-03`,
    ...(number === 0 ? {} : { endDate: `${String(2025 - number * 2)}-02` }),
    "x-bullets": number === 0 ? [...SPECIAL_BULLETS, ...own] : own,
  };
}

function resultLineOf(name: string, bulletIds: string[]) {
  const text = `The ${name} result of an invented bakery.`;
  return { id: `proof-${name}`, kind: "proof", groups: [], text, bulletIds };
}

// In the file's order. Chosen: "critical", though the fit cuts one of its
// bullets, then "close", which only comes close to an ask. "required" shares
// a bullet with "critical", and "unmatched" stands on one that matches none.
const RESULT_LINES = [
  resultLineOf("unmatched", ["notes"]),
  resultLineOf("close", ["mentoring"]),
  resultLineOf("unknown", ["tool-2", "no-such-bullet"]),
  resultLineOf("required", ["tool-13", "tool-6"]),
  {
    ...resultLineOf("critical", ["tool-3", "tool-13"]),
    asks: ["design systems"],
  },
];

const BANK_FILE = {
  meta: { version: "1.0.0", lastModified: "2026-11-02" },
  basics: {
    name: "Sample Person",
    email: "sample.person@example.com",
    url: "https://example.com",
    profiles: [{ url: "https://example.com/sample-person" }],
    location: { city: "Springfield", region: "IL", countryCode: "US" },
  },
  work: [
    ...Array.from({ length: JOB_COUNT }, (_, number) => jobOf(number)),
    {
      id: "earlier",
      name: "Harbor Print",
      position: "Designer",
      location: "Springfield, IL",
      startDate: "2012-01",
      endDate: "2014-12",
      "x-oneLine": true,
    },
  ],
  projects: [
    {
      name: "Trail Map",
      "x-bullets": [
        bulletOf(
          "trail-map",
          2025,
          "Made a trail map in JavaScript that works offline.",
          ["JavaScript"],
        ),
        bulletOf("notes", 2025, "Wrote up the notes of each week.", []),
      ],
    },
  ],
  "x-summaries": [
    {
      id: "intro",
      kind: "intro",
      groups: ["frontend"],
      text: "{title} who builds with {technologies}.",
    },
    {
      id: "opening",
      kind: "opening",
      groups: ["frontend"],
      text: "UI engineer who turns rough ideas into shipped screens.",
      headline: true,
    },
    {
      id: "hook",
      kind: "hook",
      groups: ["frontend"],
      text: "I like the part where a slow page becomes a fast one.",
    },
    {
      id: "company",
      kind: "company",
      groups: ["frontend"],
      text: "At Invented Company 0 I own the ordering screens.",
      workId: "job-0",
    },
    {
      id: "role",
      kind: "role",
      groups: ["frontend"],
      text: "I build the components other teams start from.",
      workId: "job-0",
    },
    ...RESULT_LINES,
  ],
  skills: [
    { name: "Languages and tools", keywords: ["React", "K8s", "SQL", "Figma"] },
    { name: "Technical skills", keywords: ["Testing", "Mentoring"] },
  ],
  education: [
    {
      institution: "Springfield College",
      studyType: "Bachelor of Science",
      area: "Computer Science",
      "x-location": "Springfield, IL",
    },
  ],
};

function askOf(
  id: number,
  name: string,
  label: AskRow["label"],
  facts: Partial<AskRow> = {},
): AskRow {
  return {
    id,
    deep_read_id: 1,
    position: id,
    name,
    is_other: 0,
    kind: "technology",
    label,
    quotes: JSON.stringify([name]),
    ...facts,
  };
}

function toolLabel(number: number): AskRow["label"] {
  if (number <= CRITICAL_COUNT) {
    return "critical";
  }
  return number <= CRITICAL_COUNT + REQUIRED_COUNT ? "required" : "preferred";
}

const DUTY_ID = 105;
const PEOPLE_ID = 106;
const ASKS: AskRow[] = [
  ...Array.from({ length: TOOL_COUNT }, (_, index) =>
    askOf(index + 1, toolName(index + 1), toolLabel(index + 1)),
  ),
  askOf(101, "React", "critical"),
  askOf(102, "Kubernetes", "required"),
  askOf(103, "SQL", "required"),
  askOf(104, "Figma", "preferred"),
  askOf(107, "JavaScript", "critical"),
  askOf(DUTY_ID, "design systems", "required", { kind: "duty" }),
  askOf(PEOPLE_ID, "mentoring", "preferred", { kind: "people" }),
];

const GRADES: PickGrade[] = [
  {
    askId: DUTY_ID,
    bulletKey: "brackets",
    match: "full",
    reason: "Shared forms.",
  },
  {
    askId: PEOPLE_ID,
    bulletKey: "mentoring",
    match: "soft",
    reason: "Mentored.",
  },
];

const READ: PostingRead = {
  latest: {
    id: 1,
    posting_id: 1,
    kind: "save",
    state: "done",
    model: "an-invented-model",
    skill_list_version: 1,
    text_hash: "an-invented-hash",
    is_ai_focused: 0,
    knockouts: "[]",
    instructions: "[]",
    last_error: null,
    framework_lead: "react",
    job_group: "senior_frontend",
    clean_title: "Senior Frontend Engineer",
    created_at: NOW.toISOString(),
  },
  asks: ASKS,
};

function readBank(): ResumeBank {
  const reading = readResumeBank(JSON.stringify(BANK_FILE));
  if (!reading.isRead) {
    throw new Error(`The invented bank is ${reading.failure}.`);
  }
  return reading.bank;
}

async function builtOfTheFixedInput() {
  const database = openTestDatabase();
  saveOwnerPhone(database, "(555) 010-0142", NOW);
  const bank = readBank();
  const ids = new Map(bulletsOf(bank).map(({ id }, index) => [id, index + 1]));
  const input: PickInput = {
    bank,
    asks: ASKS,
    grades: GRADES,
    rules: {
      pairs: [
        {
          technology: "Postgres",
          countsFor: "SQL",
          strength: "proof",
          isBothWays: false,
        },
      ],
      swaps: [{ term: "K8s", equalTerm: "Kubernetes" }],
    },
    frameworkLead: READ.latest.framework_lead,
    now: NOW,
  };
  const end = await fittedEndOf(
    database,
    makeResumePdf,
    { created_at: NOW.toISOString() },
    { input, pickedEndOf: (cut) => pickedEndOf(READ, ids, cut) },
  );
  database.close();
  if (end.state !== "built") {
    throw new Error("The fixed input was not built.");
  }
  return end;
}

test(
  "a build of one fixed input gives what it gave at this version of the picking",
  async () => {
    const { content, pdf, bullets } = await builtOfTheFixedInput();

    const { pageCount, lines } = await readPdfLines(pdf);
    const sha256 = createHash("sha256")
      .update(JSON.stringify({ content, lines }))
      .digest("hex");

    // The input still reaches the fitting: it cuts a bullet that proves its ask.
    expect(pageCount).toBe(2);
    expect(
      bullets.some((row) => row.placement === "missed" && row.match === "full"),
    ).toBe(true);
    expect({ version: PICKING_RULES_VERSION, sha256 }, CHANGED).toEqual(STORED);
  },
  BUILD_TIMEOUT_MILLISECONDS,
);
