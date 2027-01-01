import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { queueTask } from "../../mail/task-queries.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { listFeedPostings } from "../posting-queries.ts";
import { insertScore, queueScorePosting } from "../score-queries.ts";
import { addPosting, SAVED_AT } from "./saved-job-state.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const LIMIT = 100;

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): number {
  return insertProfileVersion(database, {
    body: "Text",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  }).id;
}

function stateOf(key: string) {
  const row = listFeedPostings(database, "new", NOW, {
    limit: LIMIT,
  }).postings.find((posting) => posting.canonical_key === key);
  return {
    canDo: row?.can_do,
    wantIt: row?.want_it,
    worthApplying: row?.worth_applying,
    taskStatus: row?.score_task_status,
    hasProfile: row?.has_profile,
  };
}

describe("listFeedPostings, the score of each posting", () => {
  test("gives no score, no task and no profile for a posting that has none", () => {
    addPosting(database, "a");

    expect(stateOf("a")).toEqual({
      canDo: null,
      wantIt: null,
      worthApplying: null,
      taskStatus: null,
      hasProfile: 0,
    });
  });

  test("gives the latest score's three numbers, and the profile flag once one is saved", () => {
    const first = addProfile();
    const second = addProfile();
    const { id } = addPosting(database, "a");
    addPosting(database, "other");
    insertScore(database, {
      postingId: id,
      profileVersionId: first,
      canDo: 10,
      wantIt: 20,
      worthApplying: 30,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: SAVED_AT,
    });
    insertScore(database, {
      postingId: id,
      profileVersionId: second,
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: SAVED_AT,
    });

    expect(stateOf("a")).toEqual({
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
      taskStatus: null,
      hasProfile: 1,
    });
    expect(stateOf("other")).toMatchObject({ canDo: null, hasProfile: 1 });
    expect(
      listFeedPostings(database, "new", NOW, { limit: LIMIT }).postings,
    ).toHaveLength(2);
  });

  test("gives the status of the newest score_posting task of that posting only", () => {
    const { id } = addPosting(database, "a");
    addPosting(database, "other");
    queueScorePosting(database, id, NOW);
    database.prepare("UPDATE task SET status = 'failed'").run();
    queueScorePosting(database, id, NOW, true);

    expect(stateOf("a").taskStatus).toBe("queued");
    expect(stateOf("other").taskStatus).toBeNull();
  });

  test.each([
    ["queued", "queued"],
    ["running", "queued"],
    ["done", null],
    ["failed", null],
  ])(
    "with no score task, gives for a %s read task the status %s",
    (readStatus, shown) => {
      const { id } = addPosting(database, "a");
      addPosting(database, "other");
      queueTask(database, "deep_read_posting", { postingId: id }, NOW, NOW);
      database.prepare("UPDATE task SET status = ?").run(readStatus);

      expect(stateOf("a").taskStatus).toBe(shown);
      expect(stateOf("other").taskStatus).toBeNull();
    },
  );

  test("gives the score task's status while a read is queued too", () => {
    const { id } = addPosting(database, "a");
    queueScorePosting(database, id, NOW);
    database.prepare("UPDATE task SET status = 'failed'").run();
    queueTask(database, "deep_read_posting", { postingId: id }, NOW, NOW);

    expect(stateOf("a").taskStatus).toBe("failed");
  });
});

describe("listFeedPostings, the industry and summary of each posting", () => {
  test("gives the listing's industry and the latest score's summary, with no score tags", () => {
    const profile = addProfile();
    const { id } = addPosting(database, "a");
    addPosting(database, "plain");
    database
      .prepare("UPDATE listing SET industry = 'Software' WHERE posting_id = ?")
      .run(id);
    insertScore(database, {
      postingId: id,
      profileVersionId: profile,
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      summary: "Own the editor.",
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: SAVED_AT,
    });

    const rows = listFeedPostings(database, "new", NOW, {
      limit: LIMIT,
    }).postings;
    const scored = rows.find((row) => row.canonical_key === "a");
    const plain = rows.find((row) => row.canonical_key === "plain");

    expect(scored).toMatchObject({
      industry: "Software",
      summary: "Own the editor.",
    });
    expect(scored).not.toHaveProperty("tech_tags");
    expect(plain).toMatchObject({
      industry: null,
      summary: null,
    });
  });
});

describe("listFeedPostings, the company label of each posting", () => {
  test("gives the latest score's label, null when it has none or there is no score, and the listing's industry either way", () => {
    const first = addProfile();
    const second = addProfile();
    const labeled = addPosting(database, "labeled").id;
    const dropped = addPosting(database, "dropped").id;
    addPosting(database, "unscored");
    database.prepare("UPDATE listing SET industry = 'Software'").run();
    const score = {
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      basis: "full_description" as const,
      model: "claude-opus-5-5",
      createdAt: SAVED_AT,
    };
    for (const postingId of [labeled, dropped]) {
      insertScore(database, {
        ...score,
        postingId,
        profileVersionId: first,
        companyLabel: "Payroll software",
      });
    }
    insertScore(database, {
      ...score,
      postingId: labeled,
      profileVersionId: second,
      companyLabel: "Hospital network",
    });
    insertScore(database, {
      ...score,
      postingId: dropped,
      profileVersionId: second,
    });

    const rows = listFeedPostings(database, "new", NOW, {
      limit: LIMIT,
    }).postings;

    expect(
      Object.fromEntries(
        rows.map((row) => [
          row.canonical_key,
          [row.company_label, row.industry],
        ]),
      ),
    ).toEqual({
      labeled: ["Hospital network", "Software"],
      dropped: [null, "Software"],
      unscored: [null, "Software"],
    });
  });
});
