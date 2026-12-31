import { describe, expect, test } from "vitest";
import type { ApplicationHistory } from "../application-history-queries.ts";
import { summarizeOutcomes } from "../application-outcomes.ts";
import type { SavedJobStatus } from "../../jobs/saved-job-queries.ts";

type Move = readonly [to: string, at: string];

const FIRST_WEEK = "2026-12-06";
const MONDAY = "2026-12-07T09:00:00.000Z";
const TUESDAY = "2026-12-08T09:00:00.000Z";
const THURSDAY = "2026-12-10T09:00:00.000Z";

let nextEventId = 1;

function history(status: SavedJobStatus, moves: readonly Move[]) {
  const savedJobId = nextEventId;
  let from: string | null = null;
  const rows = moves.map(([to, at]) => {
    nextEventId += 1;
    const row = {
      id: nextEventId,
      saved_job_id: savedJobId,
      from_status: from,
      to_status: to,
      at,
      recorded_at: at,
      note: null,
    };
    from = to;
    return row;
  });
  const applied = rows.find((row) => row.to_status === "applied");
  const result: ApplicationHistory = {
    savedJobId,
    status,
    appliedAt: applied?.at ?? MONDAY,
    moves: rows,
  };
  return result;
}

function summarize(histories: readonly ApplicationHistory[]) {
  return summarizeOutcomes(histories, FIRST_WEEK, "UTC");
}

describe("summarizeOutcomes", () => {
  test("keeps only histories applied in or after the first week", () => {
    const summary = summarize([
      history("applied", [["applied", "2026-12-05T23:59:00.000Z"]]),
      history("applied", [["applied", MONDAY]]),
      history("applied", [["applied", "2026-12-20T09:00:00.000Z"]]),
    ]);

    expect(summary.sent).toBe(2);
    expect(summary.waiting).toBe(2);
  });

  test("counts a reply, an interview and an offer only after the first move to Applied", () => {
    const summary = summarize([
      history("offer", [
        ["saved", MONDAY],
        ["interviewing", MONDAY],
        ["applied", TUESDAY],
        ["offer", THURSDAY],
      ]),
      history("applied", [
        ["interviewing", MONDAY],
        ["applied", TUESDAY],
      ]),
    ]);

    expect(summary).toMatchObject({
      sent: 2,
      replied: 1,
      interviewed: 0,
      offered: 1,
      replyDays: [2],
    });
  });

  test("counts a rejection as a reply and No response as none", () => {
    const summary = summarize([
      history("rejected", [
        ["applied", MONDAY],
        ["rejected", TUESDAY],
      ]),
      history("no_response", [
        ["applied", MONDAY],
        ["no_response", THURSDAY],
      ]),
      history("applied", [["applied", MONDAY]]),
    ]);

    expect(summary).toMatchObject({
      sent: 3,
      waiting: 1,
      replied: 1,
      interviewed: 0,
      rejected: 1,
      replyDays: [1],
    });
  });

  test("counts a job closed as No response after an interview as interviewed", () => {
    const summary = summarize([
      history("no_response", [
        ["applied", MONDAY],
        ["interviewing", TUESDAY],
        ["no_response", THURSDAY],
      ]),
    ]);

    expect(summary).toMatchObject({
      replied: 1,
      interviewed: 1,
      rejected: 0,
      standing: { noResponse: 1, interviewing: 0 },
    });
  });

  test("splits Rejected by where the latest move to Rejected came from", () => {
    const summary = summarize([
      history("rejected", [
        ["applied", MONDAY],
        ["rejected", TUESDAY],
      ]),
      history("rejected", [
        ["applied", MONDAY],
        ["interviewing", TUESDAY],
        ["rejected", THURSDAY],
      ]),
      history("rejected", [
        ["applied", MONDAY],
        ["interviewing", TUESDAY],
        ["rejected", TUESDAY],
        ["applied", THURSDAY],
        ["rejected", THURSDAY],
      ]),
    ]);

    expect(summary.rejected).toBe(3);
    expect(summary.standing).toMatchObject({
      rejectedAfterInterview: 1,
      rejectedWithoutInterview: 2,
    });
  });

  test("counts each status now and leaves Saved and Reviewing out of standing", () => {
    const summary = summarize([
      history("interviewing", [["applied", MONDAY]]),
      history("offer", [["applied", MONDAY]]),
      history("accepted", [["applied", MONDAY]]),
      history("withdrawn", [["applied", MONDAY]]),
      history("saved", [
        ["applied", MONDAY],
        ["saved", TUESDAY],
      ]),
      history("reviewing", [
        ["applied", MONDAY],
        ["reviewing", TUESDAY],
      ]),
    ]);

    expect(summary.sent).toBe(6);
    expect(summary.standing).toEqual({
      interviewing: 1,
      offer: 1,
      accepted: 1,
      applied: 0,
      noResponse: 0,
      withdrawn: 1,
      rejectedAfterInterview: 0,
      rejectedWithoutInterview: 0,
    });
  });

  test("gives reply days in calendar days in UTC, 0 for the same day", () => {
    const summary = summarize([
      history("interviewing", [
        ["applied", "2026-12-07T08:00:00.000Z"],
        ["interviewing", "2026-12-07T23:59:00.000Z"],
      ]),
      history("interviewing", [
        ["applied", "2026-12-07T23:59:00.000Z"],
        ["interviewing", "2026-12-08T00:01:00.000Z"],
      ]),
      history("interviewing", [
        ["applied", MONDAY],
        ["interviewing", "2026-12-21T09:00:00.000Z"],
      ]),
    ]);

    expect(summary.replyDays).toEqual([0, 1, 14]);
  });

  test("gives reply days in calendar days at a fixed offset", () => {
    const summary = summarizeOutcomes(
      [
        history("interviewing", [
          ["applied", "2026-12-08T04:00:00.000Z"],
          ["interviewing", "2026-12-08T06:00:00.000Z"],
        ]),
      ],
      FIRST_WEEK,
      "-05:00",
    );

    expect(summary.replyDays).toEqual([1]);
  });

  test("has nothing to count in a range with no application", () => {
    expect(summarize([])).toMatchObject({
      sent: 0,
      waiting: 0,
      replied: 0,
      replyDays: [],
    });
  });
});
