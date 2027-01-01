import { joinedText } from "@job-finder/anthropic-client/message-content";
import type { Database } from "@job-finder/database/database-connection";
import { findJobDetails } from "@job-finder/database/job-details-queries";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { queueScorePosting } from "@job-finder/database/score-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createScorePosting } from "../score-posting-handler.ts";
import { runTick } from "../tick.ts";
import { storeBank, storeChangedBank } from "./bank-state.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
  spend,
} from "./listing-state.ts";
import { addPassed } from "./replaced-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};
const NO_BANK = "No resume bank to score against.";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function answer(worthApplying = 88) {
  return claudeAnswer({
    ruledOut: [],
    canDo: 91,
    wantIt: 86,
    worthApplying,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    summary: "Own the editor.",
    summarySections: { theCompany: [], theJob: [], payAndBenefits: [] },
  });
}

function addProfile(body: string, picks?: ProfilePicks): void {
  insertProfileVersion(database, {
    body,
    minimumSalaryCents: 15_000_000,
    picks,
    createdAt: NOW.toISOString(),
  });
}

// One tick of the worker with only the score's task left to take.
async function tickAt(claude: ReturnType<typeof claudeStub>, minutes: number) {
  database.prepare("DELETE FROM task WHERE kind <> 'score_posting'").run();
  return runTick(database, minutesAfter(NOW, minutes), {
    score_posting: createScorePosting({
      createClaudeClient: claude.createClaudeClient,
      dailyCapDollars: DAILY_CAP_DOLLARS,
    }),
  });
}

function addQueued(): number {
  const postingId = addPassed(database);
  queueScorePosting(database, postingId, NOW);
  return postingId;
}

function sentPrompt(claude: ReturnType<typeof claudeStub>): string {
  return joinedText(claude.create.mock.lastCall?.[0].messages[0].content ?? "");
}

function scores() {
  return database.prepare("SELECT * FROM score ORDER BY id").all();
}

describe("the profile a score is made from", () => {
  test("is the picks and the resume for a version with picks, without its text", async () => {
    storeBank(database);
    addProfile("The old long text.", PICKS);
    addQueued();
    const claude = claudeStub(answer());

    await tickAt(claude, 0);

    const prompt = sentPrompt(claude);
    expect(prompt).toContain(
      "Kinds of role wanted: Frontend\n\nWORK HISTORY, newest first.",
    );
    expect(prompt).toContain("Lumen Audio, Senior UI Engineer, 2022-03 to now");
    expect(prompt).not.toContain("The old long text.");
  });

  test("is the text of a version with no picks, with no facts of the resume", async () => {
    storeBank(database);
    addProfile("The old long text.");
    addQueued();
    const claude = claudeStub(answer());

    await tickAt(claude, 0);

    const prompt = sentPrompt(claude);
    expect(prompt).toContain("<profile>\nThe old long text.\n");
    expect(prompt).not.toContain("WORK HISTORY");
  });

  test("has the facts of a new copy of the bank only for a score made after it", async () => {
    storeBank(database);
    addProfile("", PICKS);
    const claude = claudeStub(answer(), answer(55));
    const before = addQueued();
    await tickAt(claude, 0);
    const kept = scores();
    storeChangedBank(database, {
      work: [
        {
          id: "maple",
          name: "Maple Learning",
          position: "Engineer",
          startDate: "2026-01",
          "x-bullets": [],
        },
      ],
    });
    const after = addQueued();
    queueScorePosting(database, before, NOW);

    await tickAt(claude, 1);
    await tickAt(claude, 2);

    expect(claude.create).toHaveBeenCalledTimes(2);
    expect(sentPrompt(claude)).toContain(
      "Maple Learning, Engineer, 2026-01 to now",
    );
    expect(sentPrompt(claude)).not.toContain("Lumen Audio");
    expect(kept).toMatchObject([{ posting_id: before, worth_applying: 88 }]);
    expect(scores()).toEqual([
      ...kept,
      expect.objectContaining({ posting_id: after, worth_applying: 55 }),
    ]);
  });
});

describe("a score with picks and no resume bank", () => {
  test("fails after its three tries, with no call and no score, and the job shows as one whose score failed", async () => {
    addProfile("", PICKS);
    const postingId = addQueued();
    const claude = claudeStub(answer());

    const outcomes = [];
    for (const minutes of [0, 1, 2]) {
      outcomes.push(await tickAt(claude, minutes));
    }

    expect(outcomes).toEqual(["failed", "failed", "failed"]);
    expect(
      database.prepare("SELECT * FROM task WHERE kind = 'score_posting'").get(),
    ).toMatchObject({ status: "failed", attempts: 3, last_error: NO_BANK });
    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
    expect(findJobDetails(database, postingId)).toMatchObject({
      can_do: null,
      score_task_status: "failed",
      has_profile: 1,
    });
  });

  test("fails over the model budget too, as with no profile", async () => {
    addProfile("", PICKS);
    addQueued();
    spend(database, ALLOWANCE_MICRODOLLARS);

    await expect(tickAt(claudeStub(), 0)).resolves.toBe("failed");
  });
});
