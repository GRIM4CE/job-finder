import { hoursBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findPostingRead,
  hasDoneDeepRead,
  hasOpenDeepReadTask,
  insertDeepRead,
  type NewDeepRead,
  postingTextHash,
  queueDeepReadForPassedPosting,
  queueDeepReadOnRequest,
} from "../deep-read-queries.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
  saveListingRead,
} from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertDismissedJob, insertSavedJob } from "../saved-job-queries.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const AT = NOW.toISOString();
const DONE: Omit<
  Extract<NewDeepRead, { state: "done" }>,
  "postingId" | "textHash"
> = {
  state: "done",
  model: "a-model",
  skillListVersion: 1,
  createdAt: AT,
  isAiFocused: true,
  knockouts: [
    {
      kind: "years",
      asked: "5 years",
      minimumYears: 5,
      quote: "Five years of experience",
    },
  ],
  instructions: [{ kind: "how_to_apply", quote: "Quote the word lighthouse" }],
  asks: [
    {
      name: "React",
      isOther: false,
      kind: "technology",
      label: "critical",
      quotes: ["in React", "React and its rendering model"],
    },
    {
      name: "release notes",
      isOther: true,
      kind: "duty",
      label: "preferred",
      quotes: ["Write release notes"],
    },
  ],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addPosting(key = "northwind|engineer", hoursOld = 1): number {
  const seenAt = hoursBefore(NOW, hoursOld).toISOString();
  const { id } = insertPosting(database, {
    canonicalKey: key,
    title: "Engineer",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: seenAt,
    lastSeenAt: AT,
  });
  insertWaitingListing(database, id, AT);
  return id;
}

function done(postingId: number, textHash = "a-hash"): NewDeepRead {
  return { ...DONE, postingId, textHash };
}

function unfinished(
  postingId: number,
  state: "over_budget" | "too_short",
): NewDeepRead {
  return {
    state,
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: "a-hash",
    createdAt: AT,
  };
}

function failed(postingId: number, lastError: string): NewDeepRead {
  return {
    ...unfinished(postingId, "over_budget"),
    state: "failed",
    lastError,
  };
}

function tasks() {
  return database
    .prepare("SELECT kind, payload, status, run_after FROM task ORDER BY id")
    .all();
}

function count(table: "ask" | "deep_read"): unknown {
  return database.prepare(`SELECT count(*) AS total FROM ${table}`).get()
    ?.total;
}

describe("queueDeepReadForPassedPosting", () => {
  test("queues one deep_read_posting task, due at once, with no profile", () => {
    const postingId = addPosting();

    expect(queueDeepReadForPassedPosting(database, postingId, NOW)).toBe(true);

    expect(tasks()).toEqual([
      {
        kind: "deep_read_posting",
        payload: JSON.stringify({ postingId }),
        status: "queued",
        run_after: AT,
      },
    ]);
    expect(hasOpenDeepReadTask(database, postingId)).toBe(true);
  });

  test.each(["queued", "running", "done", "failed"])(
    "queues none when the posting has a task that is %s",
    (status) => {
      const postingId = addPosting();
      queueDeepReadForPassedPosting(database, postingId, NOW);
      database.prepare("UPDATE task SET status = ?").run(status);

      expect(queueDeepReadForPassedPosting(database, postingId, NOW)).toBe(
        false,
      );
      expect(tasks()).toHaveLength(1);
      expect(hasOpenDeepReadTask(database, postingId)).toBe(
        status === "queued" || status === "running",
      );
    },
  );

  test("queues none for a posting a rule filtered out, or one dismissed", () => {
    const filtered = addPosting("a|filtered");
    insertFilterVerdict(database, {
      postingId: filtered,
      profileVersionId: undefined,
      rule: "closed",
      outcome: "filtered",
      reason: "Closed.",
      createdAt: AT,
    });
    const dismissed = addPosting("a|dismissed");
    insertDismissedJob(database, dismissed, AT);

    expect(queueDeepReadForPassedPosting(database, filtered, NOW)).toBe(false);
    expect(queueDeepReadForPassedPosting(database, dismissed, NOW)).toBe(false);
    expect(tasks()).toEqual([]);
  });

  test("queues none for a posting past its 48 hours, and one for a saved job inside them", () => {
    const old = addPosting("a|old", 48);
    const saved = addPosting("a|saved", 47);
    insertSavedJob(database, saved, AT);

    expect(queueDeepReadForPassedPosting(database, old, NOW)).toBe(false);
    expect(queueDeepReadForPassedPosting(database, saved, NOW)).toBe(true);
  });

  test.each(["done", "failed", "over_budget", "too_short"] as const)(
    "queues none when the posting has a %s read",
    (state) => {
      const postingId = addPosting();
      if (state === "done") {
        insertDeepRead(database, done(postingId));
      } else if (state === "failed") {
        insertDeepRead(database, failed(postingId, "Why."));
      } else {
        insertDeepRead(database, unfinished(postingId, state));
      }

      expect(queueDeepReadForPassedPosting(database, postingId, NOW)).toBe(
        false,
      );
    },
  );
});

function addReadPosting(key?: string, hoursOld?: number): number {
  const postingId = addPosting(key, hoursOld);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "A made-up description.",
      industry: undefined,
      postedAt: undefined,
    },
    AT,
  );
  database.prepare("DELETE FROM task").run();
  return postingId;
}

function addFailedRead(postingId: number): void {
  insertDeepRead(database, failed(postingId, "Why."));
}

describe("queueDeepReadOnRequest", () => {
  function requestedTask(postingId: number) {
    return {
      kind: "deep_read_posting",
      payload: JSON.stringify({ postingId, ignoreBudget: true }),
      status: "queued",
      run_after: AT,
    };
  }

  test.each([
    ["a failed read", addFailedRead],
    [
      "a skipped read",
      (postingId: number) => {
        insertDeepRead(database, unfinished(postingId, "over_budget"));
      },
    ],
  ])(
    "queues one task that ignores the budget for a posting with %s, past its 48 hours too",
    (_name, addRead) => {
      const fresh = addReadPosting("a|fresh");
      const old = addReadPosting("a|old", 500);
      addRead(fresh);
      addRead(old);

      expect(queueDeepReadOnRequest(database, fresh, NOW)).toBe(true);
      expect(queueDeepReadOnRequest(database, old, NOW)).toBe(true);

      expect(tasks()).toEqual([requestedTask(fresh), requestedTask(old)]);
    },
  );

  test.each(["done", "failed"])(
    "queues another when the earlier task is %s",
    (status) => {
      const postingId = addReadPosting();
      addFailedRead(postingId);
      queueDeepReadOnRequest(database, postingId, NOW);
      database
        .prepare("UPDATE task SET status = ?, finished_at = ?")
        .run(status, AT);

      expect(queueDeepReadOnRequest(database, postingId, NOW)).toBe(true);
      expect(tasks()).toHaveLength(2);
    },
  );

  test.each(["queued", "running"])(
    "queues none while a task is %s",
    (status) => {
      const postingId = addReadPosting();
      addFailedRead(postingId);
      queueDeepReadOnRequest(database, postingId, NOW);
      database.prepare("UPDATE task SET status = ?").run(status);

      expect(queueDeepReadOnRequest(database, postingId, NOW)).toBe(false);
      expect(tasks()).toHaveLength(1);
    },
  );

  test.each([
    ["a posting that does not exist", () => 404],
    [
      "a listing that is waiting",
      () => {
        const postingId = addPosting();
        addFailedRead(postingId);
        return postingId;
      },
    ],
    [
      "a listing that is missing",
      () => {
        const postingId = addPosting();
        markListingMissing(database, postingId, "No reader could read it.");
        addFailedRead(postingId);
        return postingId;
      },
    ],
    [
      "a dismissed posting",
      () => {
        const postingId = addReadPosting();
        addFailedRead(postingId);
        insertDismissedJob(database, postingId, AT);
        return postingId;
      },
    ],
    [
      "a read in use, under a newer failed one",
      () => {
        const postingId = addReadPosting();
        insertDeepRead(database, done(postingId));
        addFailedRead(postingId);
        return postingId;
      },
    ],
  ])("queues none for %s", (_name, add) => {
    const postingId = add();

    expect(queueDeepReadOnRequest(database, postingId, NOW)).toBe(false);
    expect(tasks()).toEqual([]);
  });
});

describe("insertDeepRead", () => {
  test("adds a done read with its flag, knockouts, instructions and asks in order", () => {
    const postingId = addPosting();

    insertDeepRead(database, done(postingId));

    const read = findPostingRead(database, postingId);
    expect(read?.latest).toMatchObject({
      posting_id: postingId,
      state: "done",
      model: "a-model",
      skill_list_version: 1,
      text_hash: "a-hash",
      is_ai_focused: 1,
      knockouts: JSON.stringify(DONE.knockouts),
      instructions: JSON.stringify(DONE.instructions),
      last_error: null,
      created_at: AT,
    });
    expect(read?.asks).toMatchObject([
      {
        position: 0,
        name: "React",
        is_other: 0,
        kind: "technology",
        label: "critical",
        quotes: JSON.stringify(DONE.asks[0].quotes),
      },
      { position: 1, name: "release notes", is_other: 1, kind: "duty" },
    ]);
    expect(hasDoneDeepRead(database, postingId, "a-hash")).toBe(true);
    expect(hasDoneDeepRead(database, postingId, "another-hash")).toBe(false);
  });

  test("adds nothing for a second done read of the same text, and adds one of another text", () => {
    const postingId = addPosting();
    insertDeepRead(database, done(postingId));

    insertDeepRead(database, done(postingId));

    expect([count("deep_read"), count("ask")]).toEqual([1, 2]);
    insertDeepRead(database, done(postingId, "another-hash"));
    expect([count("deep_read"), count("ask")]).toEqual([2, 4]);
  });

  test("adds nothing for a second too_short read of the same text", () => {
    const postingId = addPosting();

    insertDeepRead(database, unfinished(postingId, "too_short"));
    insertDeepRead(database, unfinished(postingId, "too_short"));

    expect(count("deep_read")).toBe(1);
  });

  test("keeps a failed read's error to 500 characters, with no flag or lists", () => {
    const postingId = addPosting();

    insertDeepRead(database, failed(postingId, "x".repeat(600)));

    expect(findPostingRead(database, postingId)?.latest).toMatchObject({
      state: "failed",
      is_ai_focused: null,
      knockouts: null,
      instructions: null,
      last_error: "x".repeat(500),
    });
  });
});

describe("findPostingRead", () => {
  test("is undefined for a posting with no read", () => {
    expect(findPostingRead(database, addPosting())).toBeUndefined();
  });

  test("returns the newest row and no asks when there is no read in use", () => {
    const postingId = addPosting();
    insertDeepRead(database, failed(postingId, "Why."));
    insertDeepRead(database, unfinished(postingId, "over_budget"));

    const read = findPostingRead(database, postingId);

    expect(read?.latest.state).toBe("over_budget");
    expect(read?.asks).toEqual([]);
  });

  test("returns the newest done read over a newer failed one", () => {
    const postingId = addPosting();
    insertDeepRead(database, done(postingId, "first-hash"));
    insertDeepRead(database, done(postingId, "second-hash"));
    insertDeepRead(database, failed(postingId, "Why."));

    const read = findPostingRead(database, postingId);

    expect(read?.latest.text_hash).toBe("second-hash");
    expect(read?.asks).toHaveLength(2);
  });
});

describe("postingTextHash", () => {
  test("is the SHA-256 of the description in hex", () => {
    expect(postingTextHash("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(postingTextHash("abc ")).not.toBe(postingTextHash("abc"));
  });
});
