import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import { markListingMissing } from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertSavedJob } from "../saved-job-queries.ts";
import {
  findLatestScore,
  hasOpenScorePostingTask,
  hasScorePostingTask,
  insertScore,
  type NewScore,
  parseScoreReasons,
  queueScoreOnRequest,
  queueScorePosting,
  queueScoresForUnscoredPostings,
  replaceScore,
} from "../score-queries.ts";
import { addPosting, SAVED_AT } from "./saved-job-state.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const REASONS = {
  canDo: "Matches the stack.",
  wantIt: "Remote and small.",
  worthApplying: "Worth the time.",
};

const SECTIONS = {
  theJob: ["Own the editor."],
  payAndBenefits: ["$120,000 to $150,000 a year", "Equity"],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): number {
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  }).id;
}

function scoreOf(
  postingId: number,
  profileVersionId: number,
  worthApplying: number,
): NewScore {
  return {
    postingId,
    profileVersionId,
    canDo: 91,
    wantIt: 86,
    worthApplying,
    reasons: REASONS,
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
  };
}

function scoreTasks() {
  return database
    .prepare("SELECT payload, status FROM task WHERE kind = 'score_posting'")
    .all();
}

function setTaskStatus(status: string): void {
  database.prepare("UPDATE task SET status = ?").run(status);
}

describe("insertScore and findLatestScore", () => {
  test("store the three numbers, the reasons as JSON, the basis and the model", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, scoreOf(id, profile, 88));

    expect(findLatestScore(database, id)).toMatchObject({
      posting_id: id,
      profile_version_id: profile,
      can_do: 91,
      want_it: 86,
      worth_applying: 88,
      reasons: JSON.stringify(REASONS),
      basis: "full_description",
      model: "claude-opus-5-5",
      created_at: SAVED_AT,
    });
  });

  test("store and return a summary, and leave a new row with no tags", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, {
      ...scoreOf(id, profile, 88),
      summary: "Own the editor.",
    });

    expect(findLatestScore(database, id)).toMatchObject({
      summary: "Own the editor.",
    });
    expect(database.prepare("SELECT tech_tags FROM score").get()).toEqual({
      tech_tags: null,
    });
  });

  test("return no summary for a score stored without one, and leave its row with no tags", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, scoreOf(id, profile, 88));

    expect(findLatestScore(database, id)).toMatchObject({ summary: null });
    expect(database.prepare("SELECT tech_tags FROM score").get()).toEqual({
      tech_tags: null,
    });
  });

  test("store the summary sections as JSON and read them back parsed, each list in its order", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, {
      ...scoreOf(id, profile, 88),
      summarySections: SECTIONS,
    });

    expect(findLatestScore(database, id)?.summary_sections).toEqual(SECTIONS);
    expect(
      database.prepare("SELECT summary_sections FROM score").get(),
    ).toEqual({ summary_sections: JSON.stringify(SECTIONS) });
  });

  test("return undefined sections for a score stored without them, and for text that is not both lists", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");
    insertScore(database, scoreOf(id, profile, 88));
    expect(findLatestScore(database, id)?.summary_sections).toBeUndefined();
    expect(
      database.prepare("SELECT summary_sections FROM score").get(),
    ).toEqual({ summary_sections: null });

    const missingOne = { ...SECTIONS, payAndBenefits: undefined };
    for (const bad of [
      "not json",
      "null",
      "[]",
      '"text"',
      "{}",
      JSON.stringify(missingOne),
      JSON.stringify({ ...SECTIONS, theJob: "Build it." }),
      JSON.stringify({ ...SECTIONS, payAndBenefits: ["a", 2] }),
    ]) {
      database.prepare("UPDATE score SET summary_sections = ?").run(bad);
      expect(findLatestScore(database, id)?.summary_sections).toBeUndefined();
    }
  });

  test("give the job and the pay and benefits of an old row with four lists and tags", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");
    insertScore(database, scoreOf(id, profile, 88));
    database
      .prepare("UPDATE score SET summary_sections = ?, tech_tags = ?")
      .run(
        JSON.stringify({
          ...SECTIONS,
          whatTheyNeed: ["Five years of web work"],
          niceToHave: [],
        }),
        '["React"]',
      );

    expect(findLatestScore(database, id)?.summary_sections).toEqual(SECTIONS);
  });

  test("a second score for the same posting and profile version adds no row and keeps the first", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, scoreOf(id, profile, 88));
    insertScore(database, scoreOf(id, profile, 12));

    expect(database.prepare("SELECT * FROM score").all()).toHaveLength(1);
    expect(findLatestScore(database, id)?.worth_applying).toBe(88);
  });

  test("a score for a newer profile version is the latest", () => {
    const first = addProfile();
    const second = addProfile();
    const { id } = addPosting(database, "a");

    insertScore(database, scoreOf(id, first, 88));
    insertScore(database, scoreOf(id, second, 55));

    expect(findLatestScore(database, id)).toMatchObject({
      profile_version_id: second,
      worth_applying: 55,
    });
  });

  test("findLatestScore is undefined for a posting with no score, and ignores another posting's", () => {
    const profile = addProfile();
    const scored = addPosting(database, "a");
    const other = addPosting(database, "b");
    insertScore(database, scoreOf(scored.id, profile, 88));

    expect(findLatestScore(database, other.id)).toBeUndefined();
  });
});

describe("the company label of a score", () => {
  test("insertScore stores it, and stores null without one", () => {
    const profile = addProfile();
    const labeled = addPosting(database, "a").id;
    const bare = addPosting(database, "b").id;

    insertScore(database, {
      ...scoreOf(labeled, profile, 88),
      companyLabel: "Payroll software",
    });
    insertScore(database, scoreOf(bare, profile, 88));

    expect(findLatestScore(database, labeled)?.company_label).toBe(
      "Payroll software",
    );
    expect(findLatestScore(database, bare)?.company_label).toBeNull();
  });

  test("replaceScore writes a new label over the old one, and null over a label", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");
    insertScore(database, {
      ...scoreOf(id, profile, 88),
      companyLabel: "Payroll software",
    });

    replaceScore(database, {
      ...scoreOf(id, profile, 88),
      companyLabel: "Hospital network",
    });
    expect(findLatestScore(database, id)?.company_label).toBe(
      "Hospital network",
    );

    replaceScore(database, scoreOf(id, profile, 88));
    expect(findLatestScore(database, id)?.company_label).toBeNull();
    expect(
      database.prepare("SELECT count(*) AS rows FROM score").get(),
    ).toMatchObject({ rows: 1 });
  });
});

describe("the score_posting task of a posting", () => {
  test("queueScorePosting queues one due at once, and carries ignoreBudget only when told", () => {
    const { id } = addPosting(database, "a");

    queueScorePosting(database, id, NOW);
    queueScorePosting(database, id, NOW, true);

    expect(
      database.prepare("SELECT * FROM task WHERE kind = 'score_posting'").all(),
    ).toMatchObject([
      {
        kind: "score_posting",
        payload: JSON.stringify({ postingId: id }),
        status: "queued",
        run_after: NOW.toISOString(),
      },
      {
        kind: "score_posting",
        payload: JSON.stringify({ postingId: id, ignoreBudget: true }),
      },
    ]);
  });

  test("is found by its payload's postingId, whatever its status, and not by another posting's", () => {
    const first = addPosting(database, "a");
    const second = addPosting(database, "b");
    expect(hasScorePostingTask(database, first.id)).toBe(false);

    queueScorePosting(database, first.id, NOW);

    expect(hasScorePostingTask(database, first.id)).toBe(true);
    expect(hasScorePostingTask(database, second.id)).toBe(false);
    for (const status of ["queued", "running", "done", "failed"] as const) {
      setTaskStatus(status);
      expect(hasScorePostingTask(database, first.id)).toBe(true);
      expect(hasOpenScorePostingTask(database, first.id)).toBe(
        status === "queued" || status === "running",
      );
    }
  });

  test("a task queued after a failed one is open", () => {
    const { id } = addPosting(database, "a");
    queueScorePosting(database, id, NOW);
    setTaskStatus("failed");

    queueScorePosting(database, id, NOW, true);

    expect(hasOpenScorePostingTask(database, id)).toBe(true);
  });

  test("ignores the tasks of other kinds", () => {
    const { id } = addPosting(database, "a");
    database
      .prepare(
        `INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
         VALUES ('read_listing', ?, 'queued', 0, ?, ?)`,
      )
      .run(JSON.stringify({ postingId: id }), SAVED_AT, SAVED_AT);

    expect(hasScorePostingTask(database, id)).toBe(false);
  });
});

describe("queueScoresForUnscoredPostings", () => {
  function addMissing(key: string): number {
    const { id } = insertPosting(database, {
      canonicalKey: key,
      title: key,
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    database
      .prepare(
        "INSERT INTO listing (posting_id, read_status, attempts, created_at) VALUES (?, 'waiting', 0, ?)",
      )
      .run(id, SAVED_AT);
    markListingMissing(database, id, "No reader could read the page.");
    return id;
  }

  test("queues one task, without ignoreBudget, for each scorable posting that has no score and no task, and for no other", () => {
    const profile = addProfile();
    const plain = addPosting(database, "plain");
    const scored = addPosting(database, "scored");
    insertScore(database, scoreOf(scored.id, profile, 70));
    const queued = addPosting(database, "queued");
    queueScorePosting(database, queued.id, NOW);
    const saved = addPosting(database, "saved");
    insertSavedJob(database, saved.id, SAVED_AT);
    const filtered = addPosting(database, "filtered");
    insertFilterVerdict(database, {
      postingId: filtered.id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Far away.",
      createdAt: SAVED_AT,
    });
    addMissing("missing");
    const second = addPosting(database, "second");

    expect(queueScoresForUnscoredPostings(database, NOW)).toBe(2);

    expect(
      database
        .prepare(
          "SELECT payload FROM task WHERE kind = 'score_posting' ORDER BY id",
        )
        .all(),
    ).toMatchObject([
      { payload: JSON.stringify({ postingId: queued.id }) },
      { payload: JSON.stringify({ postingId: plain.id }) },
      { payload: JSON.stringify({ postingId: second.id }) },
    ]);
  });

  test("queues none a second time", () => {
    addProfile();
    addPosting(database, "a");

    expect(queueScoresForUnscoredPostings(database, NOW)).toBe(1);
    expect(queueScoresForUnscoredPostings(database, NOW)).toBe(0);
  });
});

describe("queueScoreOnRequest", () => {
  test("queues a score that ignores the budget for a posting with no score and no task", () => {
    const { id } = addPosting(database, "a");

    expect(queueScoreOnRequest(database, id, NOW)).toBe(true);

    expect(scoreTasks()).toEqual([
      {
        payload: JSON.stringify({ postingId: id, ignoreBudget: true }),
        status: "queued",
      },
    ]);
  });

  test("queues one after a task that is done or failed, and none while one is queued or running", () => {
    const { id } = addPosting(database, "a");
    queueScorePosting(database, id, NOW);

    for (const status of ["queued", "running"]) {
      setTaskStatus(status);
      expect(queueScoreOnRequest(database, id, NOW)).toBe(false);
    }
    for (const status of ["done", "failed"]) {
      setTaskStatus(status);
      expect(queueScoreOnRequest(database, id, NOW)).toBe(true);
      database.prepare("DELETE FROM task WHERE id > 1").run();
    }
  });

  test("queues none for a posting that has a score, or does not exist", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");
    insertScore(database, scoreOf(id, profile, 88));

    expect(queueScoreOnRequest(database, id, NOW)).toBe(false);
    expect(queueScoreOnRequest(database, 404, NOW)).toBe(false);
    expect(scoreTasks()).toEqual([]);
  });
});

describe("parseScoreReasons", () => {
  test("reads the three reasons", () => {
    expect(parseScoreReasons(JSON.stringify(REASONS))).toEqual(REASONS);
  });

  test.each([
    ["null", null],
    ["text that is not JSON", "not json"],
    ["a list", "[]"],
    ["a text", '"reasons"'],
    ["null in JSON", "null"],
    ["an object missing one reason", '{"canDo":"a","wantIt":"b"}'],
    [
      "an object with a reason that is not text",
      '{"canDo":"a","wantIt":"b","worthApplying":3}',
    ],
  ])("returns undefined for %s", (_name, text) => {
    expect(parseScoreReasons(text)).toBeUndefined();
  });
});
