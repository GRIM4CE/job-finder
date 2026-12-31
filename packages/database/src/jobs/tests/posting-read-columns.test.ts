import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  insertDeepRead,
  type Knockout,
  type NewAsk,
} from "../deep-read-queries.ts";
import { insertKnockoutCheck } from "../knockout-check-queries.ts";
import { countFeedPostings, listFeedPostings } from "../posting-queries.ts";
import { listSavedJobs } from "../saved-job-queries.ts";
import { insertScore } from "../score-queries.ts";
import { addPosting, SAVED_AT, saveNew, VIEWED_AT } from "./saved-job-state.ts";

const PAGE = { limit: 10 };
const MATCH_SCORE = 80;
const LOW_SCORE = 40;
const LICENSE: Knockout = {
  kind: "other",
  asked: "harbor pilot license",
  minimumYears: null,
  quote: "A harbor pilot license is a must.",
};
const YEARS: Knockout = {
  kind: "years",
  asked: "12 years",
  minimumYears: 12,
  quote: "Twelve years at sea.",
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addScore(postingId: number, worthApplying: number): void {
  const profile = insertProfileVersion(database, {
    body: "Text",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  });
  insertScore(database, {
    postingId,
    profileVersionId: profile.id,
    canDo: worthApplying,
    wantIt: worthApplying,
    worthApplying,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "a-model",
    createdAt: SAVED_AT,
  });
}

function addRead(
  postingId: number,
  knockouts: readonly Knockout[],
  textHash = "a-hash",
  asks: readonly NewAsk[] = [],
): void {
  insertDeepRead(database, {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash,
    createdAt: SAVED_AT,
    state: "done",
    isAiFocused: false,
    knockouts,
    instructions: [],
    asks,
  });
}

function addFailedRead(postingId: number): void {
  insertDeepRead(database, {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: "a-newer-hash",
    createdAt: SAVED_AT,
    state: "failed",
    lastError: "Why.",
  });
}

function addShortRead(postingId: number): void {
  insertDeepRead(database, {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: "a-short-hash",
    createdAt: SAVED_AT,
    state: "too_short",
  });
}

// An older read, the read in use and a newer failed one.
function addReads(postingId: number): void {
  addRead(postingId, [YEARS], "an-older-hash");
  addRead(postingId, [LICENSE, YEARS]);
  addFailedRead(postingId);
}

function postingWithScore(key: string, worthApplying: number): number {
  const { id } = addPosting(database, key);
  addScore(id, worthApplying);
  return id;
}

function feed(name: "new" | "low") {
  return listFeedPostings(database, name, VIEWED_AT, PAGE);
}

describe("the knockouts on the card queries", () => {
  test.each([
    ["new", MATCH_SCORE],
    ["low", LOW_SCORE],
  ] as const)(
    "are those of the read in use on the %s feed, not of a newer failed read",
    (name, worthApplying) => {
      addReads(postingWithScore("read", worthApplying));
      addFailedRead(postingWithScore("unread", worthApplying));

      const byKey = new Map(
        feed(name).postings.map((posting) => [
          posting.canonical_key,
          posting.posting_read,
        ]),
      );

      expect(byKey).toEqual(
        new Map([
          [
            "read",
            {
              knockouts: [LICENSE, YEARS],
              technologies: [],
              isTooShort: false,
            },
          ],
          ["unread", undefined],
        ]),
      );
    },
  );

  test("are those of the read in use on a saved list, and undefined without one", () => {
    addReads(saveNew(database, "read").posting_id);
    saveNew(database, "unread");

    const byTitle = new Map(
      listSavedJobs(database, "saved", PAGE).map((job) => [
        job.title,
        job.posting_read,
      ]),
    );

    expect(byTitle).toEqual(
      new Map([
        [
          "Title read",
          { knockouts: [LICENSE, YEARS], technologies: [], isTooShort: false },
        ],
        ["Title unread", undefined],
      ]),
    );
  });

  test("come with the check of the read's own text, and with none of another", () => {
    const id = postingWithScore("read", MATCH_SCORE);
    addReads(id);
    const check = { postingId: id, createdAt: SAVED_AT };
    insertKnockoutCheck(database, {
      ...check,
      textHash: "an-older-hash",
      kinds: ["degree"],
      settled: [],
    });

    expect(feed("new").postings[0].posting_read?.check).toBeUndefined();

    insertKnockoutCheck(database, {
      ...check,
      textHash: "a-hash",
      kinds: ["other"],
      settled: [0],
    });

    expect(feed("new").postings[0].posting_read).toEqual({
      knockouts: [LICENSE, YEARS],
      technologies: [],
      check: { kinds: ["other"], settled: [0] },
      isTooShort: false,
    });
  });

  test("leave a job that has them in Matches, with the same count and score", () => {
    const id = postingWithScore("read", MATCH_SCORE);
    const before = countFeedPostings(database, "new", VIEWED_AT);

    addRead(id, [LICENSE, YEARS]);

    const { postings, total } = feed("new");
    expect([before, total]).toEqual([1, 1]);
    expect(postings[0].worth_applying).toBe(MATCH_SCORE);
    expect(countFeedPostings(database, "low", VIEWED_AT)).toBe(0);
  });
});

function askOf(
  name: string,
  kind: NewAsk["kind"],
  label: NewAsk["label"],
): NewAsk {
  return { name, isOther: false, kind, label, quotes: ["A line."] };
}

describe("the technologies on the card queries", () => {
  const ASKS = [
    askOf("Zig", "technology", "preferred"),
    askOf("mentoring", "people", "required"),
    askOf("Ada", "technology", "mentioned"),
    askOf("testing", "duty", "required"),
    askOf("Elm", "technology", "critical"),
  ];
  const TECHNOLOGIES = [
    { name: "Zig", label: "preferred" },
    { name: "Ada", label: "mentioned" },
    { name: "Elm", label: "critical" },
  ];

  // An older read, the read in use and a newer failed one, and a posting with
  // only a failed read.
  function addTechnologyReads(readId: number, failedId: number): void {
    const older = [askOf("Cobol", "technology", "required")];
    addRead(readId, [], "an-older-hash", older);
    addRead(readId, [], "a-hash", ASKS);
    addFailedRead(readId);
    addFailedRead(failedId);
  }

  test.each([
    ["new", MATCH_SCORE],
    ["low", LOW_SCORE],
  ] as const)(
    "are those of the read in use, in order, on the %s feed, and none with only a failed read",
    (name, worthApplying) => {
      addTechnologyReads(
        postingWithScore("read", worthApplying),
        postingWithScore("failed", worthApplying),
      );

      const byKey = new Map(
        feed(name).postings.map((posting) => [
          posting.canonical_key,
          posting.posting_read?.technologies,
        ]),
      );

      expect(byKey).toEqual(
        new Map([
          ["read", TECHNOLOGIES],
          ["failed", undefined],
        ]),
      );
    },
  );

  test("are the same on a saved list", () => {
    addTechnologyReads(
      saveNew(database, "read").posting_id,
      saveNew(database, "failed").posting_id,
    );

    const byTitle = new Map(
      listSavedJobs(database, "saved", PAGE).map((job) => [
        job.title,
        job.posting_read?.technologies,
      ]),
    );

    expect(byTitle).toEqual(
      new Map([
        ["Title read", TECHNOLOGIES],
        ["Title failed", undefined],
      ]),
    );
  });
});

const MARKED = { knockouts: [], technologies: [], isTooShort: true };

type ReadAdder = (postingId: number) => void;

const READS: readonly (readonly [string, ReadAdder, unknown])[] = [
  ["marked", addShortRead, MARKED],
  [
    "marked-after-failure",
    (id) => {
      addFailedRead(id);
      addShortRead(id);
    },
    MARKED,
  ],
  [
    "read-before",
    (id) => {
      addRead(id, []);
      addShortRead(id);
    },
    { knockouts: [], technologies: [], isTooShort: false },
  ],
  [
    "failed-since",
    (id) => {
      addShortRead(id);
      addFailedRead(id);
    },
    undefined,
  ],
  ["none", () => undefined, undefined],
];

describe("the too-short mark on the card queries", () => {
  test("is on a posting whose newest read is too_short, and not on one with a read in use or with none", () => {
    for (const [key, add] of READS) {
      add(postingWithScore(key, MATCH_SCORE));
    }

    const byKey = new Map(
      feed("new").postings.map((posting) => [
        posting.canonical_key,
        posting.posting_read,
      ]),
    );

    expect(byKey).toEqual(
      new Map(READS.map(([key, , expected]) => [key, expected])),
    );
  });

  test("is on a saved job whose newest read is too_short", () => {
    addShortRead(saveNew(database, "short").posting_id);

    const [job] = listSavedJobs(database, "saved", PAGE);

    expect(job.posting_read).toEqual(MARKED);
  });
});
