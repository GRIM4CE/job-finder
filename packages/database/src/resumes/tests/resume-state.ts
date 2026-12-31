import type { Database } from "../../database-connection.ts";
import { addBankVersionIfNewer } from "../../bank/bank-version-queries.ts";
import {
  insertDeepRead,
  type NewAsk,
  postingTextHash,
} from "../../jobs/deep-read-queries.ts";
import { saveNew } from "../../jobs/tests/saved-job-state.ts";

export const DESCRIPTION = "Own the shared components of an invented editor.";
export const NOW = new Date("2026-12-10T12:00:00.000Z");

// What a built end holds of its PDF and its build, which the database only
// stores.
export const A_PDF = {
  pdf: new TextEncoder().encode("%PDF-invented"),
  pageCount: 2,
  layout: { sections: [] },
  phone: "(555) 010-0142",
  builtFrom: "an-invented-fingerprint",
};

export function addBank(database: Database, fileVersion = "1.0.0"): number {
  const { newest } = addBankVersionIfNewer(database, {
    fileVersion,
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: "{}",
  });
  // These tests are about a resume's tasks, not the rating a copy queues.
  database.exec("DELETE FROM task WHERE kind = 'rate_bullets'");
  return newest.id;
}

export function setDescription(
  database: Database,
  postingId: number,
  description: string,
): void {
  database
    .prepare("UPDATE listing SET description = ? WHERE posting_id = ?")
    .run(description, postingId);
}

// A saved job whose posting has text, with no task waiting.
export function addSavedWithText(database: Database, key = "a") {
  const job = saveNew(database, key);
  setDescription(database, job.posting_id, DESCRIPTION);
  database.exec("DELETE FROM task");
  return job;
}

export const REACT_ASK: NewAsk = {
  name: "React",
  isOther: false,
  kind: "technology",
  label: "required",
  quotes: ["React"],
};

// A done save read of the text in use, with one ask unless others are given.
export function addSaveRead(
  database: Database,
  postingId: number,
  asks: readonly NewAsk[] = [REACT_ASK],
) {
  const id = insertDeepRead(database, {
    postingId,
    kind: "save",
    state: "done",
    model: "claude-opus-5-6",
    skillListVersion: 1,
    textHash: postingTextHash(DESCRIPTION),
    createdAt: NOW.toISOString(),
    isAiFocused: false,
    knockouts: [],
    instructions: [],
    asks,
    frameworkLead: "react",
    jobGroup: "senior_frontend",
    cleanTitle: "Senior Frontend Engineer",
  });
  const askIds = (
    database
      .prepare("SELECT id FROM ask WHERE deep_read_id = ? ORDER BY position")
      .all(id ?? 0) as { id: number }[]
  ).map((ask) => ask.id);
  return { deepReadId: id ?? 0, askId: askIds[0], askIds };
}

export function tasksOf(database: Database) {
  return database
    .prepare("SELECT kind, payload FROM task ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}
