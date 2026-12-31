import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  type DeepReadKind,
  insertDeepRead,
  type NewAsk,
} from "../../jobs/deep-read-queries.ts";
import { insertReadComparison } from "../../jobs/read-comparison-queries.ts";
import { addPosting } from "../../jobs/tests/saved-job-state.ts";
import { openTestDatabase } from "../../test-database.ts";
import { readReadingQuality } from "../reading-quality-queries.ts";

const MODEL = "the-reader-in-use";
const OTHER_MODEL = "the-other-reader";
const PICKED_AT = "2026-12-10T12:00:00.000Z";
const BEFORE_PICK = "2026-12-10T11:59:59.999Z";

type SeededRead = {
  readonly kind?: DeepReadKind;
  readonly model?: string;
  readonly createdAt?: string;
  // Done when left out.
  readonly isFailed?: boolean;
  readonly askCount?: number;
  readonly otherAskCount?: number;
  // Left out for a posting of its own.
  readonly postingId?: number;
};

let database: Database;
let postingCount = 0;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function newPostingId(): number {
  postingCount += 1;
  return addPosting(database, `posting-${String(postingCount)}`).id;
}

function asksOf(askCount: number, otherAskCount: number): NewAsk[] {
  return Array.from({ length: askCount }, (_, position) => ({
    name: `ask ${String(position)}`,
    isOther: position < otherAskCount,
    kind: "duty",
    label: "required",
    quotes: ["a line"],
  }));
}

function addRead(read: SeededRead = {}) {
  const postingId = read.postingId ?? newPostingId();
  const common = {
    postingId,
    kind: read.kind,
    model: read.model ?? MODEL,
    skillListVersion: 1,
    textHash: `hash-${String(postingId)}-${read.createdAt ?? PICKED_AT}`,
    createdAt: read.createdAt ?? PICKED_AT,
  };
  const id = insertDeepRead(
    database,
    read.isFailed === true
      ? { ...common, state: "failed", lastError: "No answer." }
      : {
          ...common,
          state: "done",
          isAiFocused: false,
          knockouts: [],
          instructions: [],
          asks: asksOf(read.askCount ?? 0, read.otherAskCount ?? 0),
        },
  );
  if (id === undefined) {
    throw new Error("the read was not added");
  }
  return { id, postingId };
}

// A saved job: its first read, the save read after it and their comparison.
function addSavedJob(
  comparedAt: string,
  counts: {
    readonly mustHaves?: number;
    readonly missedMustHaves?: number;
    readonly missedKnockouts?: number;
  } = {},
  earlier: SeededRead = {},
): void {
  const first = addRead(earlier);
  const save = addRead({
    kind: "save",
    model: "the-save-reader",
    postingId: first.postingId,
    createdAt: comparedAt,
  });
  insertReadComparison(database, {
    deepReadId: save.id,
    earlierReadId: first.id,
    mustHaveCount: counts.mustHaves ?? 10,
    missedMustHaves: counts.missedMustHaves ?? 0,
    missedKnockouts: counts.missedKnockouts ?? 0,
    createdAt: comparedAt,
  });
}

function comparedAt(day: number): string {
  return `2026-12-${String(day).padStart(2, "0")}T13:00:00.000Z`;
}

function quality() {
  return readReadingQuality(database, { model: MODEL, since: PICKED_AT });
}

describe("readReadingQuality", () => {
  test("is all zeros with no read", () => {
    expect(quality()).toEqual({
      savedJobCount: 0,
      mustHaveCount: 0,
      missedMustHaveCount: 0,
      missedKnockoutCount: 0,
      postingsReadCount: 0,
      failedReadCount: 0,
      askCount: 0,
      otherAskCount: 0,
    });
  });

  test("counts postings, failed reads and asks, leaving out save reads, the other model and reads before the pick", () => {
    const { postingId } = addRead({ askCount: 3, otherAskCount: 1 });
    // The same posting read again, for another text, counts once.
    addRead({ postingId, createdAt: comparedAt(11), askCount: 2 });
    addRead({ isFailed: true });
    for (const left of [
      { kind: "save" },
      { model: OTHER_MODEL },
      { createdAt: BEFORE_PICK },
    ] as const) {
      addRead({ ...left, askCount: 7, otherAskCount: 7 });
      addRead({ ...left, isFailed: true });
    }

    expect(quality()).toMatchObject({
      postingsReadCount: 1,
      failedReadCount: 1,
      askCount: 5,
      otherAskCount: 1,
    });
  });

  test("counts every read of the model with no pick", () => {
    addRead({ createdAt: BEFORE_PICK, askCount: 2 });
    addRead({ model: OTHER_MODEL });
    addSavedJob(comparedAt(1), {}, { createdAt: BEFORE_PICK });

    const counted = { model: MODEL, since: undefined };

    expect(readReadingQuality(database, counted)).toMatchObject({
      savedJobCount: 1,
      postingsReadCount: 2,
      askCount: 2,
    });
  });

  test("sums the 20 newest comparisons whose earlier read counts", () => {
    // Two more than are judged, older than the rest and with far more missed.
    for (const day of [1, 2]) {
      addSavedJob(comparedAt(day), {
        mustHaves: 100,
        missedMustHaves: 100,
        missedKnockouts: 100,
      });
    }
    for (let day = 3; day <= 22; day += 1) {
      addSavedJob(comparedAt(day), {
        mustHaves: 10,
        missedMustHaves: 1,
        missedKnockouts: day === 3 ? 2 : 0,
      });
    }
    for (const earlier of [
      { model: OTHER_MODEL },
      { createdAt: BEFORE_PICK },
    ]) {
      addSavedJob(comparedAt(23), { missedKnockouts: 100 }, earlier);
    }

    expect(quality()).toMatchObject({
      savedJobCount: 20,
      mustHaveCount: 200,
      missedMustHaveCount: 20,
      missedKnockoutCount: 2,
    });
  });
});
