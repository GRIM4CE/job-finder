import { daysBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  type DeepReadKind,
  findPostingRead,
  insertDeepRead,
  type NewAsk,
} from "../../jobs/deep-read-queries.ts";
import {
  listCountedPostings,
  listPostingAsks,
} from "../../jobs/posting-ask-queries.ts";
import { insertSavedJob } from "../../jobs/saved-job-queries.ts";
import {
  addPosting,
  rowsOf,
  SAVED_AT,
  setStatus,
} from "../../jobs/tests/saved-job-state.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  insertSuggestedSkillNames,
  listOtherAsks,
  listSuggestedPostingAsks,
  listSuggestedSkillNames,
} from "../suggested-skill-name-queries.ts";

const NOW = new Date("2026-12-23T12:00:00.000Z");

let database: Database;
let readCount = 0;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function daysOld(days: number): string {
  return daysBefore(NOW, days).toISOString();
}

function ask(name: string, isOther = true, quotes = [`Line of ${name}.`]) {
  return {
    name,
    isOther,
    kind: "duty",
    label: "required",
    quotes,
  } satisfies NewAsk;
}

function addRead(
  postingId: number,
  asks: readonly NewAsk[],
  read: { readonly daysOld?: number; readonly kind?: DeepReadKind } = {},
): void {
  readCount += 1;
  insertDeepRead(database, {
    postingId,
    kind: read.kind,
    state: "done",
    model: "an-invented-model",
    skillListVersion: 1,
    textHash: `hash-${String(readCount)}`,
    createdAt: daysOld(read.daysOld ?? 1),
    isAiFocused: false,
    knockouts: [],
    instructions: [],
    asks,
  });
}

function newPostingId(): number {
  readCount += 1;
  return addPosting(database, `posting-${String(readCount)}`).id;
}

function setPostingText(postingId: number, company: string): void {
  database
    .prepare("UPDATE posting SET company = ? WHERE id = ?")
    .run(company, postingId);
  database
    .prepare("UPDATE listing SET description = ? WHERE posting_id = ?")
    .run(`The text of ${company}.`, postingId);
}

function sentNames(): string[] {
  return listOtherAsks(database, NOW).map(({ name }) => name);
}

describe("listOtherAsks", () => {
  test("gives each ask named other its posting and its first quote, of every label, the newest read first", () => {
    const older = newPostingId();
    addRead(older, [ask("vendor care")], { daysOld: 3 });
    const newer = newPostingId();
    addRead(newer, [
      ask("supplier talks", true, ["First line.", "Second line."]),
      { ...ask("trade shows"), label: "mentioned" },
    ]);

    expect(listOtherAsks(database, NOW)).toEqual([
      {
        id: expect.any(Number) as number,
        postingId: newer,
        name: "supplier talks",
        quote: "First line.",
      },
      {
        id: expect.any(Number) as number,
        postingId: newer,
        name: "trade shows",
        quote: "Line of trade shows.",
      },
      {
        id: expect.any(Number) as number,
        postingId: older,
        name: "vendor care",
        quote: "Line of vendor care.",
      },
    ]);
  });

  test("leaves out a read that is not the one in use", () => {
    const readAgain = newPostingId();
    addRead(readAgain, [ask("first read again")], { daysOld: 2 });
    addRead(readAgain, [ask("second read")]);
    const saved = newPostingId();
    addRead(saved, [ask("save read")], { daysOld: 2, kind: "save" });
    addRead(saved, [ask("arrival read after the save read")]);

    expect(sentNames()).toEqual(["second read", "save read"]);
  });

  test("leaves out a read 57 days old and keeps one 56 days old", () => {
    addRead(newPostingId(), [ask("too old")], { daysOld: 57 });
    addRead(newPostingId(), [ask("old enough")], { daysOld: 56 });

    expect(sentNames()).toEqual(["old enough"]);
  });

  test("leaves out asks that have a name on the list", () => {
    addRead(newPostingId(), [ask("testing", false), ask("vendor care")]);

    expect(sentNames()).toEqual(["vendor care"]);
  });
});

function suggest(
  names: readonly string[],
  run: { readonly version?: number; readonly daysOld: number },
): void {
  const postingId = newPostingId();
  addRead(
    postingId,
    names.map((name) => ask(name)),
  );
  const askIds = findPostingRead(database, postingId)?.asks.map(({ id }) => id);
  insertSuggestedSkillNames(database, {
    names: names.map((name, index) => ({
      name,
      askIds: [askIds?.[index] ?? 0],
    })),
    skillListVersion: run.version ?? 1,
    suggestedAt: daysOld(run.daysOld),
  });
}

function shownNames(version: number): string[] {
  return listSuggestedSkillNames(database, version).map(({ name }) => name);
}

describe("listSuggestedSkillNames", () => {
  test("gives the rows of the newest run for the skill list in use", () => {
    suggest(["vendor care"], { daysOld: 14 });
    suggest(["localization", "customer calls"], { daysOld: 7 });
    suggest(["of another list"], { version: 2, daysOld: 0 });

    expect(shownNames(1)).toEqual(["localization", "customer calls"]);
  });

  test("gives none with a newer skill list", () => {
    suggest(["vendor care"], { daysOld: 7 });

    expect(shownNames(2)).toEqual([]);
  });

  test("gives each ask its posting's company, text and quotes, the newest read first", () => {
    const older = newPostingId();
    setPostingText(older, "Fieldnote");
    addRead(older, [ask("vendor care")], { daysOld: 3 });
    const newer = newPostingId();
    setPostingText(newer, "Harbor Mill");
    addRead(newer, [ask("vendor talks")]);
    const askIds = listOtherAsks(database, NOW).map(({ id }) => id);
    insertSuggestedSkillNames(database, {
      names: [{ name: "vendor management", askIds: askIds.toReversed() }],
      skillListVersion: 1,
      suggestedAt: daysOld(0),
    });

    expect(listSuggestedSkillNames(database, 1)).toEqual([
      {
        name: "vendor management",
        asks: [
          {
            postingId: newer,
            company: "Harbor Mill",
            description: "The text of Harbor Mill.",
            quotes: ["Line of vendor talks."],
          },
          {
            postingId: older,
            company: "Fieldnote",
            description: "The text of Fieldnote.",
            quotes: ["Line of vendor care."],
          },
        ],
      },
    ]);
  });
});

// A read posting whose job is saved.
function addSavedRead(asks: readonly NewAsk[]) {
  const postingId = newPostingId();
  addRead(postingId, asks);
  const job = insertSavedJob(database, postingId, SAVED_AT);
  if (job === undefined) {
    throw new Error("the posting was not saved");
  }
  return job;
}

function askIdsOf(postingId: number): number[] {
  return findPostingRead(database, postingId)?.asks.map(({ id }) => id) ?? [];
}

function suggestFor(name: string, askIds: readonly number[], days = 7): void {
  insertSuggestedSkillNames(database, {
    names: [{ name, askIds }],
    skillListVersion: 1,
    suggestedAt: daysOld(days),
  });
}

const suggestedPostingAskNames = () =>
  listSuggestedPostingAsks(database).map(({ name }) => name);

describe("listSuggestedPostingAsks", () => {
  test("gives an ask that two suggestions hold twice, with each and the ask's facts", () => {
    const job = addSavedRead([ask("vendor care")]);
    const [askId] = askIdsOf(job.posting_id);
    suggestFor("vendor management", [askId], 14);
    suggestFor("supplier work", [askId]);

    const held = {
      postingId: job.posting_id,
      kind: "duty",
      name: "vendor care",
      label: "required",
      quotes: JSON.stringify(["Line of vendor care."]),
      askId,
      suggestionId: expect.any(Number) as number,
    };
    expect(listSuggestedPostingAsks(database)).toEqual([
      { ...held, suggestedName: "vendor management", suggestedAt: daysOld(14) },
      { ...held, suggestedName: "supplier work", suggestedAt: daysOld(7) },
    ]);
  });

  test("gives only the other asks that a suggestion holds", () => {
    const job = addSavedRead([
      ask("held"),
      ask("held by none"),
      ask("testing", false),
    ]);
    const [held, , listed] = askIdsOf(job.posting_id);
    suggestFor("vendor management", [held, listed]);

    expect(suggestedPostingAskNames()).toEqual(["held"]);
  });

  test("leaves out a job never saved and a dismissed one", () => {
    const unsaved = newPostingId();
    addRead(unsaved, [ask("never saved")]);
    const dismissed = addSavedRead([ask("dismissed")]);
    setStatus(database, dismissed.id, "dismissed");
    const kept = addSavedRead([ask("kept")]);
    suggestFor(
      "vendor management",
      [unsaved, dismissed.posting_id, kept.posting_id].flatMap(askIdsOf),
    );

    expect(suggestedPostingAskNames()).toEqual(["kept"]);
  });

  test("leaves out an ask of a read no longer in use", () => {
    const job = addSavedRead([ask("first read")]);
    const firstAskIds = askIdsOf(job.posting_id);
    addRead(job.posting_id, [ask("second read")]);
    suggestFor("vendor management", [
      ...firstAskIds,
      ...askIdsOf(job.posting_id),
    ]);

    expect(suggestedPostingAskNames()).toEqual(["second read"]);
  });

  test("leaves the ask and suggestion rows as they were when the page reads", () => {
    const job = addSavedRead([ask("vendor care"), ask("testing", false)]);
    suggestFor("testing", [askIdsOf(job.posting_id)[0]]);
    const tables = () =>
      ["ask", "suggested_skill_name"].map((table) => rowsOf(database, table));
    const before = tables();

    listCountedPostings(database);
    listPostingAsks(database);
    listSuggestedPostingAsks(database);

    expect(tables()).toEqual(before);
  });
});
