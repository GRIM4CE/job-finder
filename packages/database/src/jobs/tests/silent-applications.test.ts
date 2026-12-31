import { minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  changeSavedJobStatus,
  listStatusEvents,
  type SavedJobRow,
} from "../saved-job-queries.ts";
import type { SavedJobStatus } from "../saved-job-queries.ts";
import {
  CLOSED_BY_APP_NOTE,
  closeSilentApplications,
} from "../silent-applications.ts";
import { saveNew } from "./saved-job-state.ts";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const MINUTES_PER_DAY = 1440;
const DAYS_BEFORE_CLOSING = 30;
const A_MINUTE_SHORT = DAYS_BEFORE_CLOSING * MINUTES_PER_DAY - 1;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function minutesBeforeNow(minutes: number): string {
  return minutesBefore(NOW, minutes).toISOString();
}

function move(job: SavedJobRow, status: SavedJobStatus, at: string): void {
  changeSavedJobStatus(database, {
    savedJobId: job.id,
    postingId: job.posting_id,
    status,
    at,
    recordedAt: at,
  });
}

function appliedAt(key: string, minutesAgo: number): SavedJobRow {
  const job = saveNew(database, key);
  move(job, "applied", minutesBeforeNow(minutesAgo));
  return job;
}

function statusOf(job: SavedJobRow): string {
  return (
    database
      .prepare("SELECT status FROM saved_job WHERE id = ?")
      .get(job.id) as { status: string }
  ).status;
}

describe("closeSilentApplications", () => {
  test("closes an Applied job at exactly 30 days and leaves one a minute short", () => {
    const exact = appliedAt("a", DAYS_BEFORE_CLOSING * MINUTES_PER_DAY);
    const short = appliedAt("b", A_MINUTE_SHORT);

    expect(closeSilentApplications(database, NOW)).toBe(1);

    expect(statusOf(exact)).toBe("no_response");
    expect(statusOf(short)).toBe("applied");
  });

  test("records closed_from applied and one history row from applied to no_response, dated at the run, with the note", () => {
    const job = appliedAt("a", A_MINUTE_SHORT + 5 * MINUTES_PER_DAY);

    closeSilentApplications(database, NOW);

    const row = database
      .prepare("SELECT closed_from FROM saved_job WHERE id = ?")
      .get(job.id);
    expect(row).toEqual({ closed_from: "applied" });
    const events = listStatusEvents(database, job.id);
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({
      from_status: "applied",
      to_status: "no_response",
      at: NOW.toISOString(),
      recorded_at: NOW.toISOString(),
      note: CLOSED_BY_APP_NOTE,
    });
  });

  test("goes by the latest move to Applied, not the first", () => {
    const job = appliedAt("a", 40 * MINUTES_PER_DAY);
    move(job, "reviewing", minutesBeforeNow(35 * MINUTES_PER_DAY));
    move(job, "applied", minutesBeforeNow(10 * MINUTES_PER_DAY));

    expect(closeSilentApplications(database, NOW)).toBe(0);
    expect(statusOf(job)).toBe("applied");
  });

  test("leaves jobs in every other status", () => {
    const statuses = ["saved", "reviewing", "interviewing", "offer"] as const;
    const jobs = statuses.map((status) => {
      const job = saveNew(database, status);
      move(job, status, minutesBeforeNow(60 * MINUTES_PER_DAY));
      return job;
    });

    expect(closeSilentApplications(database, NOW)).toBe(0);
    expect(jobs.map(statusOf)).toEqual([...statuses]);
  });

  test("closes an imported job", () => {
    const job = appliedAt("a", 45 * MINUTES_PER_DAY);
    database
      .prepare("UPDATE saved_job SET origin = 'import' WHERE id = ?")
      .run(job.id);

    expect(closeSilentApplications(database, NOW)).toBe(1);
    expect(statusOf(job)).toBe("no_response");
  });

  test("adds no row the second time", () => {
    const job = appliedAt("a", 45 * MINUTES_PER_DAY);
    closeSilentApplications(database, NOW);
    const before = listStatusEvents(database, job.id);

    expect(closeSilentApplications(database, NOW)).toBe(0);
    expect(listStatusEvents(database, job.id)).toEqual(before);
  });

  test("throws and changes no job when one cannot be closed, then closes them all on the next call", () => {
    const first = appliedAt("a", 45 * MINUTES_PER_DAY);
    const second = appliedAt("b", 45 * MINUTES_PER_DAY);
    database.exec(
      `CREATE TRIGGER refuse_second BEFORE INSERT ON status_event
         WHEN NEW.to_status = 'no_response' AND NEW.saved_job_id = ${second.id}
       BEGIN SELECT RAISE(ABORT, 'cannot close'); END`,
    );

    expect(() => closeSilentApplications(database, NOW)).toThrow(
      /cannot close/,
    );
    expect([statusOf(first), statusOf(second)]).toEqual(["applied", "applied"]);
    expect(listStatusEvents(database, first.id)).toHaveLength(2);

    database.exec("DROP TRIGGER refuse_second");

    expect(closeSilentApplications(database, NOW)).toBe(2);
    expect([statusOf(first), statusOf(second)]).toEqual([
      "no_response",
      "no_response",
    ]);
  });
});
