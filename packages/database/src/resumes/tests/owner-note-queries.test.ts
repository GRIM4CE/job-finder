import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { saveNew } from "../../jobs/tests/saved-job-state.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import {
  addOwnerNote,
  listOwnerNotes,
  removeOwnerNote,
} from "../owner-note-queries.ts";
import type { ResumeState } from "../resume-queries.ts";
import { addBank, NOW } from "./resume-state.ts";

const LATER = new Date("2026-12-11T08:30:00.000Z");
const WHOLE = { about: "resume", bankBulletId: null } as const;

let database: Database;
let bankVersionId: number;

beforeEach(() => {
  database = openTestDatabase();
  bankVersionId = addBank(database);
});

afterEach(() => {
  database.close();
});

// A resume of a saved job of its own, in the state given.
function addResumeRow(key: string, state: ResumeState): number {
  const row = database
    .prepare(
      `INSERT INTO resume (saved_job_id, bank_version_id, state, created_at)
       VALUES (?, ?, ?, ?)
       RETURNING id`,
    )
    .get(
      saveNew(database, key).id,
      bankVersionId,
      state,
      NOW.toISOString(),
    ) as { id: number };
  return row.id;
}

function addWhole(resumeId: number, note: string, now: Date = NOW): void {
  addOwnerNote(database, { resumeId, note, ...WHOLE }, now);
}

function addOnBullet(resumeId: number, bankBulletId: number | null): void {
  const about = "bullet";
  const note = "Too short.";
  addOwnerNote(database, { resumeId, note, about, bankBulletId }, NOW);
}

// The ids of three wordings of the bank.
function addWordings(): number[] {
  return findOrAddBankBullets(database, {
    bankVersionId,
    bullets: ["feed", "map", "off"].map((key) => ({ key, text: key })),
    now: NOW,
  }).map(({ id }) => id);
}

// A resume with a line of a job and a line of a project.
function addResumeWithLines(
  state: ResumeState,
  [ofJob, ofProject]: readonly number[],
): number {
  const resumeId = addResumeRow("a", state);
  const entryOf = (heading: string, bankBulletId: number | undefined) => ({
    heading,
    dates: null,
    lines: [{ bankBulletId, text: heading }],
  });
  const content = {
    jobs: [entryOf("Engineer", ofJob)],
    projects: [entryOf("A side project", ofProject)],
  };
  database
    .prepare("UPDATE resume SET content = ? WHERE id = ?")
    .run(JSON.stringify(content), resumeId);
  return resumeId;
}

function notesOf(resumeId: number): string[] {
  return listOwnerNotes(database, resumeId).map(({ note }) => note);
}

describe("addOwnerNote", () => {
  test("adds a row with the time it is given", () => {
    const resumeId = addResumeRow("a", "built");

    addWhole(resumeId, "Too short.", LATER);

    expect(listOwnerNotes(database, resumeId)).toEqual([
      {
        id: 1,
        resume_id: resumeId,
        note: "Too short.",
        created_at: LATER.toISOString(),
        about: "resume",
        bank_bullet_id: null,
        archive_id: null,
      },
    ]);
  });

  test.each(["building", "failed", "over_budget"] as const)(
    "adds none for a resume that is %s",
    (state) => {
      const resumeId = addResumeRow("a", state);

      addWhole(resumeId, "Too short.");

      expect(notesOf(resumeId)).toEqual([]);
    },
  );

  test("adds none for a resume that is not there", () => {
    addWhole(404, "Too short.");

    expect(notesOf(404)).toEqual([]);
  });

  test.each([
    ["a job", 0],
    ["a project", 1],
  ])("saves a note on a bullet that is a line of %s", (_entry, place) => {
    const wordings = addWordings();
    const resumeId = addResumeWithLines("built", wordings);

    addOnBullet(resumeId, wordings[place] ?? 0);

    expect(listOwnerNotes(database, resumeId)).toMatchObject([
      { note: "Too short.", about: "bullet", bank_bullet_id: wordings[place] },
    ]);
  });

  test.each([
    ["a bullet of the bank that is on no line of it", 2],
    ["no bullet", 3],
  ])("saves nothing for %s", (_name, place) => {
    const wordings = addWordings();
    const resumeId = addResumeWithLines("built", wordings);

    addOnBullet(resumeId, wordings[place] ?? null);

    expect(notesOf(resumeId)).toEqual([]);
  });

  test("saves nothing for a line of a resume that is not built", () => {
    const wordings = addWordings();
    const resumeId = addResumeWithLines("failed", wordings);

    addOnBullet(resumeId, wordings[0] ?? 0);

    expect(notesOf(resumeId)).toEqual([]);
  });

  test("saves a note on the summary with no bullet", () => {
    const resumeId = addResumeRow("a", "built");
    const about = "summary";
    const note = "Too vague.";

    addOwnerNote(database, { resumeId, note, about, bankBulletId: null }, NOW);

    expect(listOwnerNotes(database, resumeId)).toMatchObject([
      { note, about, bank_bullet_id: null },
    ]);
  });
});

describe("listOwnerNotes", () => {
  test("gives one resume's notes, the oldest first, and never another's", () => {
    const first = addResumeRow("a", "built");
    const second = addResumeRow("b", "built");

    addWhole(first, "Written first.", LATER);
    addWhole(second, "Another's.");
    addWhole(first, "Written second.");

    expect(notesOf(first)).toEqual(["Written first.", "Written second."]);
    expect(notesOf(second)).toEqual(["Another's."]);
  });
});

describe("removeOwnerNote", () => {
  test("deletes one note", () => {
    const resumeId = addResumeRow("a", "built");
    addWhole(resumeId, "Kept.");
    addWhole(resumeId, "Removed.");
    const [, removed] = listOwnerNotes(database, resumeId);

    removeOwnerNote(database, removed.id);

    expect(notesOf(resumeId)).toEqual(["Kept."]);
  });
});
