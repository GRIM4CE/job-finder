import type { Database } from "@job-finder/database/database-connection";
import {
  findPostingRead,
  insertDeepRead,
  postingTextHash,
  queueDeepReadForPassedPosting,
} from "@job-finder/database/deep-read-queries";
import { findKnockoutCheck } from "@job-finder/database/knockout-check-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { fakePostingRead } from "@job-finder/anthropic-client/fake-claude-client";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type {
  JevRequest,
  TypeSafeClientFactory,
} from "@job-finder/typesafe-client/typesafe-client";
import { minutesAfter, minutesBefore } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  createDeepReadPosting,
  failDeepReadPosting,
} from "../deep-read-posting-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank } from "./bank-state.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
  spend,
} from "./listing-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
const LICENSE_LINE =
  "A current license from the issuing authority is required for this work";
const STATUS_LINE = "A legal status to work here is required";
const DESCRIPTION = [
  "About the team",
  "We keep the software of a small invented harbor, where a handful of people look after the schedules, the berth records and the tide tables that every boat relies on. The work is calm, written down, and shared between two teams that meet once a week to agree on what comes next. New people spend their first month beside someone who has done the job before.",
  "What you will do",
  "- Build new editor features in React with TypeScript.",
  "- Keep the schedule screens readable for people who check them in bad weather and in a hurry.",
  "What you need",
  "- Five years of professional experience building web products is required.",
  `- ${LICENSE_LINE}.`,
  `- ${STATUS_LINE}.`,
  "- An approval by an authority is required before the first day.",
].join("\n");
const ANSWER = fakePostingRead(`Company: Harbor & Finch\n\n${DESCRIPTION}`);
const HOME = { city: "Lanternby", region: "Westmere", country: "Iceland" };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

// A copy of the fixture bank, at an invented place.
function storeInventedBank(countryCode = "IS"): void {
  storeBank(database, { city: HOME.city, region: HOME.region, countryCode });
}

function addPosting(): number {
  const postingId = addWaitingPosting(database);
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
      description: DESCRIPTION,
      industry: undefined,
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  database.prepare("DELETE FROM task").run();
  return postingId;
}

// The fake client's answers, or an error for every call, with each request
// kept.
function jevStub(failure?: Error) {
  const requests: JevRequest[] = [];
  const createTypeSafeClient: TypeSafeClientFactory = (context) => {
    const fake = createFakeTypeSafeClient(context);
    return {
      context,
      systemOne: {
        ask(request, details) {
          requests.push(request);
          return failure === undefined
            ? fake.systemOne.ask(request, details)
            : Promise.reject(failure);
        },
      },
    };
  };
  return { createTypeSafeClient, requests };
}

function handlerOf(
  jev: ReturnType<typeof jevStub>,
  claude = claudeStub(claudeAnswer(ANSWER)),
) {
  return createDeepReadPosting({
    createClaudeClient: claude.createClaudeClient,
    createTypeSafeClient: jev.createTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

function checkOf(postingId: number) {
  const row = findKnockoutCheck(
    database,
    postingId,
    postingTextHash(DESCRIPTION),
  );
  return row === undefined
    ? undefined
    : {
        kinds: JSON.parse(row.kinds) as unknown,
        settled: JSON.parse(row.settled) as unknown,
      };
}

function checks() {
  return database.prepare("SELECT * FROM knockout_check").all();
}

function states() {
  return database
    .prepare("SELECT state FROM deep_read ORDER BY id")
    .all()
    .map((row) => row.state);
}

// As a run that saved the read and no check.
function addDoneRead(postingId: number): void {
  insertDeepRead(database, {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: postingTextHash(DESCRIPTION),
    createdAt: NOW.toISOString(),
    state: "done",
    isAiFocused: false,
    knockouts: [
      {
        kind: "other",
        asked: "legal status to work here",
        minimumYears: null,
        quote: STATUS_LINE,
      },
    ],
    instructions: [],
    asks: [],
  });
}

function deepReadTask() {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'deep_read_posting'")
    .get();
}

// The mail check each tick schedules is cleared first, so it never takes the
// tick from the read task.
function tickAt(handler: ReturnType<typeof handlerOf>, minutes: number) {
  database.prepare("DELETE FROM task WHERE kind <> 'deep_read_posting'").run();
  return runTick(
    database,
    minutesAfter(NOW, minutes),
    { deep_read_posting: handler },
    { deep_read_posting: failDeepReadPosting },
  );
}

describe("the deep_read_posting handler, the second check", () => {
  test("saves one check for a text, and a second run calls nothing", async () => {
    storeInventedBank();
    const postingId = addPosting();
    const claude = claudeStub(claudeAnswer(ANSWER), claudeAnswer(ANSWER));
    const jev = jevStub();

    await handlerOf(jev, claude)(database, NOW, { postingId });
    await handlerOf(jev, claude)(database, NOW, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    // The posting, the license and the legal status.
    expect(jev.requests).toHaveLength(3);
    expect(checks()).toHaveLength(1);
    // The status is the third knockout of the read, after years and license.
    expect(checkOf(postingId)).toEqual({ kinds: ["other"], settled: [2] });
  });

  test("makes only the check in a run that finds the read and no check", async () => {
    storeInventedBank();
    const postingId = addPosting();
    addDoneRead(postingId);
    const claude = claudeStub();
    const jev = jevStub();

    await handlerOf(jev, claude)(database, NOW, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(states()).toEqual(["done"]);
    expect(checkOf(postingId)).toEqual({ kinds: ["other"], settled: [0] });
  });

  test("sends Jev the home, the item's words and the description, and nothing else about the owner", async () => {
    storeInventedBank();
    const postingId = addPosting();
    addDoneRead(postingId);
    const jev = jevStub();

    await handlerOf(jev)(database, NOW, { postingId });

    expect(jev.requests.map((request) => request.state)).toEqual([
      { posting: DESCRIPTION },
      {
        home: HOME,
        requirement: {
          asked: "legal status to work here",
          words_in_posting: STATUS_LINE,
        },
      },
    ]);
  });

  test.each([
    ["with no bank", () => undefined],
    [
      "with a country code that has no name",
      () => {
        storeInventedBank("QQ");
      },
    ],
    [
      "with a country code in no code's form",
      () => {
        storeInventedBank("");
      },
    ],
  ])("sends no home and settles nothing %s", async (_name, arrange) => {
    arrange();
    const postingId = addPosting();
    addDoneRead(postingId);
    const jev = jevStub();

    await handlerOf(jev)(database, NOW, { postingId });

    expect(Object.keys(jev.requests[1].state as object)).toEqual([
      "requirement",
    ]);
    expect(Object.keys(jev.requests[1].questions)).toEqual(["vetting"]);
    expect(checkOf(postingId)).toEqual({ kinds: ["other"], settled: [] });
  });

  test("makes no check after a read that failed", async () => {
    const postingId = addPosting();
    const jev = jevStub();
    const claude = claudeStub(claudeAnswer({ ...ANSWER, asks: [] }));

    await handlerOf(jev, claude)(database, NOW, { postingId });

    expect(states()).toEqual(["failed"]);
    expect(jev.requests).toEqual([]);
    expect(checks()).toEqual([]);
  });

  test("leaves no check and no failed read when Jev fails for the last time", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    const handler = handlerOf(jevStub(new Error("Jev could not be reached.")));

    expect(await tickAt(handler, 0)).toBe("failed");
    expect(await tickAt(handler, 1)).toBe("failed");
    expect(await tickAt(handler, 2)).toBe("failed");

    expect(deepReadTask()).toMatchObject({
      status: "failed",
      attempts: 3,
      last_error: "Jev could not be reached.",
    });
    expect(states()).toEqual(["done"]);
    expect(checks()).toEqual([]);
    expect(findPostingRead(database, postingId)?.latest.state).toBe("done");
  });

  test("leaves no check and no failed read when the worker stops partway for the third time", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    addDoneRead(postingId);
    // Its lock ran out on its last try.
    database
      .prepare(
        `UPDATE task SET status = 'running', attempts = 3, locked_until = ?`,
      )
      .run(minutesBefore(NOW, 1).toISOString());
    const jev = jevStub();

    await tickAt(handlerOf(jev), 0);

    expect(deepReadTask()).toMatchObject({ status: "failed" });
    expect(jev.requests).toEqual([]);
    expect(states()).toEqual(["done"]);
    expect(checks()).toEqual([]);
  });

  test("skips the check over the budget, and the task is done", async () => {
    const postingId = addPosting();
    queueDeepReadForPassedPosting(database, postingId, NOW);
    addDoneRead(postingId);
    spend(database, ALLOWANCE_MICRODOLLARS);
    const jev = jevStub();

    expect(await tickAt(handlerOf(jev), 0)).toBe("done");

    expect(deepReadTask()).toMatchObject({ status: "done", attempts: 1 });
    expect(jev.requests).toEqual([]);
    expect(checks()).toEqual([]);
  });

  test("makes the check past the budget for a task that says ignoreBudget", async () => {
    const postingId = addPosting();
    spend(database, ALLOWANCE_MICRODOLLARS);

    await handlerOf(jevStub())(database, NOW, {
      postingId,
      ignoreBudget: true,
    });

    expect(states()).toEqual(["done"]);
    expect(checks()).toHaveLength(1);
  });
});
