import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findResumeLayout,
  type ResumeLayout,
} from "../resume-layout-queries.ts";
import {
  findBuildingResume,
  finishResume,
  type ResumeEnd,
  startResume,
} from "../resume-queries.ts";
import {
  A_PDF,
  addBank,
  addSavedWithText,
  addSaveRead,
  NOW,
} from "./resume-state.ts";

const LAYOUT: ResumeLayout = {
  title: 0.9,
  sections: [
    { kind: "paragraphs", paragraphs: [["Builds", "screens."]] },
    {
      kind: "entries",
      entries: [{ role: 0.85, bullets: [["Cut page weight."]] }],
    },
    { kind: "rows", rows: [["React"]] },
  ],
  topThird: { held: [2], lower: [1] },
};

const BUILT: ResumeEnd = {
  ...A_PDF,
  layout: LAYOUT,
  state: "built",
  content: { jobs: [], projects: [] },
  grade: "B",
  bullets: [],
  asks: [],
  topGaps: [],
};

let database: Database;
let resumeId: number;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
  const job = addSavedWithText(database);
  addSaveRead(database, job.posting_id);
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  resumeId = findBuildingResume(database, job.posting_id)?.id ?? 0;
});

afterEach(() => {
  database.close();
});

const rows = () =>
  database
    .prepare("SELECT resume_id FROM resume_layout")
    .all()
    .map((row) => ({ ...row }));

test("a build that ends built keeps its layout in one row", () => {
  finishResume(database, resumeId, BUILT, NOW);

  expect(rows()).toEqual([{ resume_id: resumeId }]);
  expect(findResumeLayout(database, resumeId)).toEqual(LAYOUT);
});

test("a layout stored before the result lines reads as before", () => {
  const stored =
    '{"sections":[{"kind":"paragraphs","paragraphs":[["Builds screens."]]}]}';
  database
    .prepare("INSERT INTO resume_layout (resume_id, layout) VALUES (?, ?)")
    .run(resumeId, stored);

  expect(findResumeLayout(database, resumeId)).toStrictEqual({
    sections: [{ kind: "paragraphs", paragraphs: [["Builds screens."]] }],
  });
});

test("a layout stored before the top third reads with none", () => {
  const older = { title: LAYOUT.title, sections: LAYOUT.sections };
  database
    .prepare("INSERT INTO resume_layout (resume_id, layout) VALUES (?, ?)")
    .run(resumeId, JSON.stringify(older));

  expect(findResumeLayout(database, resumeId)).toStrictEqual(older);
});

test("a build that fails keeps no layout", () => {
  const end = { state: "failed", lastError: "The AI did not answer." } as const;

  finishResume(database, resumeId, end, NOW);

  expect(rows()).toEqual([]);
  expect(findResumeLayout(database, resumeId)).toBeUndefined();
});

test("a built end on a row that is not building keeps no layout", () => {
  finishResume(database, resumeId, { state: "over_budget" }, NOW);

  finishResume(database, resumeId, BUILT, NOW);

  expect(rows()).toEqual([]);
});
