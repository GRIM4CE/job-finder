import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  changeSavedJobStatus,
  type SavedJobStatus,
} from "../../jobs/saved-job-queries.ts";
import { saveNew } from "../../jobs/tests/saved-job-state.ts";
import { openTestDatabase } from "../../test-database.ts";
import { listApplicationHistories } from "../application-history-queries.ts";

type Move = { readonly status: SavedJobStatus; readonly at: string };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addJob(key: string, moves: readonly Move[]): number {
  const saved = saveNew(database, key);
  for (const move of moves) {
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: move.status,
      at: move.at,
      recordedAt: move.at,
    });
  }
  return saved.id;
}

describe("listApplicationHistories", () => {
  test("leaves out a job never moved to Applied and a job Dismissed now", () => {
    addJob("saved", []);
    addJob("reviewing", [{ status: "reviewing", at: "2026-12-02T09:00:00Z" }]);
    addJob("dismissed", [
      { status: "applied", at: "2026-12-02T09:00:00Z" },
      { status: "dismissed", at: "2026-12-03T09:00:00Z" },
    ]);
    const kept = addJob("kept", [
      { status: "applied", at: "2026-12-04T09:00:00Z" },
    ]);

    expect(
      listApplicationHistories(database).map((history) => history.savedJobId),
    ).toEqual([kept]);
  });

  test("keeps an imported job", () => {
    const imported = addJob("imported", [
      { status: "applied", at: "2026-11-02T09:00:00Z" },
    ]);
    database
      .prepare("UPDATE saved_job SET origin = 'import' WHERE id = ?")
      .run(imported);

    expect(listApplicationHistories(database)).toMatchObject([
      { savedJobId: imported, status: "applied" },
    ]);
  });

  test("gives appliedAt as the first move to Applied when there are two", () => {
    addJob("twice", [
      { status: "applied", at: "2026-12-02T09:00:00Z" },
      { status: "saved", at: "2026-12-03T09:00:00Z" },
      { status: "applied", at: "2026-12-04T09:00:00Z" },
    ]);

    expect(listApplicationHistories(database)).toMatchObject([
      { appliedAt: "2026-12-02T09:00:00Z", status: "applied" },
    ]);
  });

  test("orders the histories by appliedAt", () => {
    const later = addJob("later", [
      { status: "applied", at: "2026-12-05T09:00:00Z" },
    ]);
    const earlier = addJob("earlier", [
      { status: "applied", at: "2026-12-01T09:00:00Z" },
    ]);

    expect(
      listApplicationHistories(database).map((history) => history.savedJobId),
    ).toEqual([earlier, later]);
  });

  test("gives the moves oldest first", () => {
    addJob("moved", [
      { status: "applied", at: "2026-12-02T09:00:00Z" },
      { status: "interviewing", at: "2026-12-03T09:00:00Z" },
    ]);

    const [history] = listApplicationHistories(database);

    expect(history?.moves.map((move) => move.to_status)).toEqual([
      "saved",
      "applied",
      "interviewing",
    ]);
  });
});
