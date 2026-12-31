import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  addBank,
  addSavedWithText,
  addSaveRead,
  DESCRIPTION,
  NOW,
  REACT_ASK,
} from "../../resumes/tests/resume-state.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  insertDeepRead,
  type NewAsk,
  postingTextHash,
} from "../deep-read-queries.ts";
import {
  listCountedPostings,
  listPostingAsks,
} from "../posting-ask-queries.ts";
import { addPosting, setStatus } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
});

afterEach(() => {
  database.close();
});

const askNamed = (name: string, facts: Partial<NewAsk> = {}): NewAsk => ({
  ...REACT_ASK,
  name,
  quotes: [name],
  ...facts,
});

const OTHER_ASK = askNamed("release planning", { isOther: true, kind: "duty" });

function addRead(
  postingId: number,
  state: "done" | "failed",
  asks: readonly NewAsk[],
): void {
  const read = {
    postingId,
    model: "an-invented-model",
    skillListVersion: 1,
    textHash: postingTextHash(DESCRIPTION),
    createdAt: NOW.toISOString(),
  };
  insertDeepRead(
    database,
    state === "done"
      ? {
          ...read,
          state,
          isAiFocused: false,
          knockouts: [],
          instructions: [],
          asks,
        }
      : { ...read, state, lastError: "It could not be read." },
  );
}

// A saved job with a done save read of these asks, unless given no asks.
function addJob(key: string, asks?: readonly NewAsk[]) {
  const job = addSavedWithText(database, key);
  if (asks !== undefined) {
    addSaveRead(database, job.posting_id, asks);
  }
  return job;
}

const askedNames = () => listPostingAsks(database).map(({ name }) => name);
const countedIds = () => listCountedPostings(database).map(({ id }) => id);

describe("listPostingAsks", () => {
  test("gives each ask of a saved, read posting with its facts", () => {
    const job = addJob("a", [
      askNamed("React", { label: "critical", quotes: ["React", "in React"] }),
    ]);

    expect(listPostingAsks(database).map((ask) => ({ ...ask }))).toEqual([
      {
        postingId: job.posting_id,
        kind: "technology",
        name: "React",
        label: "critical",
        quotes: JSON.stringify(["React", "in React"]),
      },
    ]);
  });

  test("gives the highest posting id first, and a posting's asks in the read's order", () => {
    addJob("a", [askNamed("Vue")]);
    addJob("b", [askNamed("Svelte"), askNamed("Astro")]);

    expect(askedNames()).toEqual(["Svelte", "Astro", "Vue"]);
  });

  test("leaves out an ask named other", () => {
    addJob("a", [OTHER_ASK, askNamed("React")]);

    expect(askedNames()).toEqual(["React"]);
  });

  test("takes the read in use: the done save read over the arrival read", () => {
    const job = addJob("a");
    addRead(job.posting_id, "done", [askNamed("Vue")]);
    addSaveRead(database, job.posting_id, [askNamed("Svelte")]);

    expect(askedNames()).toEqual(["Svelte"]);
  });
});

describe("the jobs counted", () => {
  test.each(["saved", "rejected", "applied", "no_response"])(
    "count a job that is %s",
    (status) => {
      const job = addJob("a", [REACT_ASK]);
      setStatus(database, job.id, status);

      expect(countedIds()).toEqual([job.posting_id]);
      expect(askedNames()).toEqual(["React"]);
    },
  );

  test("count a job whose asks are all other, with no ask of it", () => {
    const job = addJob("a", [OTHER_ASK]);

    expect(countedIds()).toEqual([job.posting_id]);
    expect(askedNames()).toEqual([]);
  });

  test("leave out a dismissed job", () => {
    const job = addJob("a", [REACT_ASK]);
    setStatus(database, job.id, "dismissed");

    expect(countedIds()).toEqual([]);
    expect(askedNames()).toEqual([]);
  });

  test("leave out a job never saved", () => {
    const { id } = addPosting(database, "a");
    database
      .prepare("UPDATE listing SET description = ? WHERE posting_id = ?")
      .run(DESCRIPTION, id);
    addRead(id, "done", [REACT_ASK]);

    expect(countedIds()).toEqual([]);
    expect(askedNames()).toEqual([]);
  });

  test("leave out a saved job whose read failed", () => {
    const job = addJob("a");
    addRead(job.posting_id, "failed", []);

    expect(countedIds()).toEqual([]);
  });

  test("leave out a saved job whose read waits", () => {
    addJob("a");

    expect(countedIds()).toEqual([]);
  });
});

describe("listCountedPostings", () => {
  test("gives the id, title, company and text in use, the highest id first", () => {
    const first = addJob("a", [REACT_ASK]);
    const second = addJob("b", [REACT_ASK]);

    expect(listCountedPostings(database)).toEqual(
      [
        [second.posting_id, "Title b"],
        [first.posting_id, "Title a"],
      ].map(([id, title]) => ({
        id,
        title,
        company: "Northwind Labs",
        description: DESCRIPTION,
      })),
    );
  });

  test("gives the text the owner typed, once it has been read", () => {
    const typed = "A description the owner typed.";
    const job = addJob("a", [REACT_ASK]);
    database
      .prepare(
        `INSERT INTO owner_listing
           (posting_id, description, text_hash, read_status, updated_at)
         VALUES (?, ?, ?, 'typed', ?)`,
      )
      .run(job.posting_id, typed, postingTextHash(typed), NOW.toISOString());

    expect(countedIds()).toEqual([]);

    insertDeepRead(database, {
      postingId: job.posting_id,
      state: "done",
      model: "an-invented-model",
      skillListVersion: 1,
      textHash: postingTextHash(typed),
      createdAt: NOW.toISOString(),
      isAiFocused: false,
      knockouts: [],
      instructions: [],
      asks: [askNamed("Vue")],
    });

    expect(listCountedPostings(database)).toMatchObject([
      { description: typed },
    ]);
    expect(askedNames()).toEqual(["Vue"]);
  });
});
