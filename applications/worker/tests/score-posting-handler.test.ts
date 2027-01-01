import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import {
  markListingMissing,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import {
  findLatestScore,
  hasScorePostingTask,
  queueScorePosting,
} from "@job-finder/database/score-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createScorePosting } from "../score-posting-handler.ts";
import { runTick } from "../tick.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  modelCalls,
  NOW,
  spend,
} from "./listing-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
const SCORE = {
  ruledOut: [],
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: {
    canDo: "Matches the stack.",
    wantIt: "Remote and small.",
    worthApplying: "Worth the time.",
  },
  summary: "Own the editor and sharing features in a small team.",
  summarySections: {
    theCompany: ["Document editing software", "About 40 people"],
    theJob: ["Own the editor and sharing features."],
    payAndBenefits: ["$120,000 to $150,000 a year"],
  },
};
const OPUS_USAGE = { input_tokens: 3000, output_tokens: 1000 };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function answer(overrides: Record<string, unknown> = {}) {
  return claudeAnswer({ ...SCORE, ...overrides }, { usage: OPUS_USAGE });
}

function addProfile(body = "Ten years building web products."): number {
  return insertProfileVersion(database, {
    body,
    minimumSalaryCents: 15_000_000,
    createdAt: NOW.toISOString(),
  }).id;
}

function addScorable(): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "Build the editor.",
      industry: "Software",
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  for (const rule of ["closed", "salary"] as const) {
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule,
      outcome: "pass",
      reason: "Passes.",
      createdAt: NOW.toISOString(),
    });
  }
  return postingId;
}

function filterPosting(postingId: number): void {
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule: "location",
    outcome: "filtered",
    reason: "Far away.",
    createdAt: NOW.toISOString(),
  });
}

function run(
  claude: ReturnType<typeof claudeStub>,
  payload: unknown,
  now: Date = NOW,
  dailyCapDollars: number = DAILY_CAP_DOLLARS,
): Promise<void> {
  return createScorePosting({
    createClaudeClient: claude.createClaudeClient,
    dailyCapDollars,
  })(database, now, payload);
}

function queueOnly(postingId: number): void {
  database.prepare("DELETE FROM task").run();
  queueScorePosting(database, postingId, NOW);
}

function minutesAfterNow(minutes: number): string {
  return minutesAfter(NOW, minutes).toISOString();
}

// The mail check each tick schedules is cleared first, so it never takes the
// tick from the score task.
async function tickAt(claude: ReturnType<typeof claudeStub>, minutes: number) {
  database.prepare("DELETE FROM task WHERE kind <> 'score_posting'").run();
  return runTick(database, new Date(minutesAfterNow(minutes)), {
    score_posting: createScorePosting({
      createClaudeClient: claude.createClaudeClient,
      dailyCapDollars: DAILY_CAP_DOLLARS,
    }),
  });
}

function scoreTask() {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'score_posting'")
    .get();
}

function scores() {
  return database.prepare("SELECT * FROM score ORDER BY id").all();
}

describe("the score_posting handler, with nothing to do", () => {
  test("does nothing for a listing that is waiting, missing, or absent, and needs no profile", async () => {
    const claude = claudeStub(answer());
    const waiting = addWaitingPosting(database);
    const missing = addWaitingPosting(database);
    markListingMissing(database, missing, "No reader could read the page.");

    await run(claude, { postingId: waiting });
    await run(claude, { postingId: missing });
    await run(claude, { postingId: 404 });

    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
  });

  test("does nothing for a posting with a filtered verdict that is not saved", async () => {
    addProfile();
    const claude = claudeStub(answer());
    const postingId = addScorable();
    filterPosting(postingId);

    await run(claude, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
  });

  test("does nothing for a filtered posting that was dismissed, however it was filtered", async () => {
    addProfile();
    const claude = claudeStub(answer());
    const postingId = addScorable();
    filterPosting(postingId);
    insertDismissedJob(database, postingId, NOW.toISOString());

    await run(claude, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
  });

  test("when a score exists for the latest profile version, makes no call and adds no row", async () => {
    const profileId = addProfile();
    const claude = claudeStub(answer(), answer({ worthApplying: 10 }));
    const postingId = addScorable();
    await run(claude, { postingId });
    expect(findLatestScore(database, postingId)?.profile_version_id).toBe(
      profileId,
    );

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(scores()).toHaveLength(1);
    expect(modelCalls(database)).toHaveLength(1);
  });
});

describe("the score_posting handler, with no profile", () => {
  test("throws that there is no profile to score against, and makes no call", async () => {
    const claude = claudeStub(answer());
    const postingId = addScorable();

    await expect(run(claude, { postingId })).rejects.toThrow(
      "No profile to score against.",
    );

    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
  });

  test("fails the task after its three tries, a minute apart", async () => {
    const claude = claudeStub(answer());
    const postingId = addScorable();
    queueOnly(postingId);

    const outcomes = [];
    for (const minutes of [0, 1, 2]) {
      outcomes.push(await tickAt(claude, minutes));
    }

    expect(outcomes).toEqual(["failed", "failed", "failed"]);
    expect(scoreTask()).toMatchObject({
      status: "failed",
      attempts: 3,
      last_error: "No profile to score against.",
    });
    expect(claude.create).not.toHaveBeenCalled();
  });
});

describe("the score_posting handler, over the model budget", () => {
  test("makes no call and stores no row, however much is spent past the allowance", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer());
    spend(database, ALLOWANCE_MICRODOLLARS);

    await run(claude, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(scores()).toEqual([]);
    expect(modelCalls(database)).toHaveLength(1);
  });

  test("makes no call when the daily cap is 0", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer());

    await run(claude, { postingId }, NOW, 0);

    expect(claude.create).not.toHaveBeenCalled();
  });

  test("still calls Claude for a task that says ignoreBudget, and the call counts in the spend", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer());
    spend(database, ALLOWANCE_MICRODOLLARS + 10_000_000);

    await run(claude, { postingId, ignoreBudget: true });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(scores()).toHaveLength(1);
    expect(modelCalls(database)).toHaveLength(2);
  });

  test("calls Claude while a microdollar of the allowance is left", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer());
    spend(database, ALLOWANCE_MICRODOLLARS - 1);

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
  });
});

describe("the score_posting handler, scoring", () => {
  test("asks Claude and stores the score against the latest profile version, with the basis and the model", async () => {
    addProfile("An old profile.");
    const latest = addProfile("A newer profile.");
    const postingId = addScorable();
    const claude = claudeStub(answer());

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    const prompt = claude.create.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain("A newer profile.");
    expect(prompt).not.toContain("An old profile.");
    expect(prompt).toContain("Title: Product Engineer");
    expect(prompt).toContain("Description: Build the editor.");
    expect(scores()).toMatchObject([
      {
        posting_id: postingId,
        profile_version_id: latest,
        can_do: 91,
        want_it: 86,
        worth_applying: 88,
        reasons: JSON.stringify(SCORE.reasons),
        summary: SCORE.summary,
        tech_tags: null,
        summary_sections: JSON.stringify(SCORE.summarySections),
        basis: "full_description",
        model: "claude-opus-5-6",
        created_at: NOW.toISOString(),
      },
    ]);
    expect(modelCalls(database)).toMatchObject([
      {
        feature: "scoring",
        model: "claude-opus-5-6",
        cost_microdollars: 32_000,
        posting_id: postingId,
      },
    ]);
  });

  test("stores the answer's two company lines in summary_sections, under theCompany", async () => {
    addProfile();
    const postingId = addScorable();

    await run(claudeStub(answer()), { postingId });

    expect(
      findLatestScore(database, postingId)?.summary_sections?.theCompany,
    ).toEqual(["Document editing software", "About 40 people"]);
  });

  test.each(["Document editing software", null])(
    "stores the answer's company label %j as the score's",
    async (companyLabel) => {
      addProfile();
      const postingId = addScorable();

      await run(claudeStub(answer({ companyLabel })), { postingId });

      expect(findLatestScore(database, postingId)?.company_label).toBe(
        companyLabel,
      );
    },
  );

  test("keeps a score from claude-opus-5-5 for the latest profile version", async () => {
    addProfile();
    const postingId = addScorable();
    await run(claudeStub(answer()), { postingId });
    database.prepare("UPDATE score SET model = 'claude-opus-5-5'").run();
    const before = scores();
    const claude = claudeStub(answer({ worthApplying: 10 }));

    await run(claude, { postingId });

    expect(claude.create).not.toHaveBeenCalled();
    expect(before).toMatchObject([{ model: "claude-opus-5-5" }]);
    expect(scores()).toEqual(before);
  });

  test("scores a saved posting that has a filtered verdict, and stores its sections", async () => {
    const profileId = addProfile();
    const postingId = addScorable();
    filterPosting(postingId);
    insertSavedJob(database, postingId, NOW.toISOString());
    const claude = claudeStub(answer());

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(findLatestScore(database, postingId)).toMatchObject({
      profile_version_id: profileId,
      summary_sections: SCORE.summarySections,
    });
  });

  test("scores again against a newer profile version when the posting's score is for an older one", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer(), answer({ worthApplying: 55 }));
    await run(claude, { postingId });
    const newer = addProfile("A newer profile.");

    await run(claude, { postingId });

    expect(claude.create).toHaveBeenCalledTimes(2);
    expect(findLatestScore(database, postingId)).toMatchObject({
      profile_version_id: newer,
      worth_applying: 55,
    });
  });

  test("rejects a payload with no posting id", async () => {
    await expect(run(claudeStub(), {})).rejects.toThrow(
      "The score_posting payload has no postingId.",
    );
    await expect(run(claudeStub(), null)).rejects.toThrow(
      "The score_posting payload has no postingId.",
    );
  });
});

describe("the score_posting handler, when the call fails", () => {
  test("throws the error from the call, stores nothing, and records no row for a call that got no answer", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(new Error("The network is down."));

    await expect(run(claude, { postingId })).rejects.toThrow(
      "The network is down.",
    );

    expect(scores()).toEqual([]);
    expect(modelCalls(database)).toEqual([]);
  });

  test("throws an unusable answer, and records the row of the call that got it", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(answer({ worthApplying: 101 }));

    await expect(run(claude, { postingId })).rejects.toThrow(
      /not a whole number from 0 to 100/,
    );

    expect(scores()).toEqual([]);
    expect(modelCalls(database)).toHaveLength(1);
  });

  test("is tried three times, a minute apart, and then failed, each try that got an answer having its row", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(
      answer({ canDo: -1 }),
      answer({ canDo: -1 }),
      answer({ canDo: -1 }),
    );
    queueOnly(postingId);

    expect(await tickAt(claude, 0)).toBe("failed");
    expect(scoreTask()).toMatchObject({
      status: "queued",
      run_after: minutesAfterNow(1),
    });
    expect(await tickAt(claude, 1)).toBe("failed");
    expect(await tickAt(claude, 2)).toBe("failed");

    expect(scoreTask()).toMatchObject({ status: "failed", attempts: 3 });
    expect(claude.create).toHaveBeenCalledTimes(3);
    expect(modelCalls(database)).toHaveLength(3);
    expect(scores()).toEqual([]);
    expect(hasScorePostingTask(database, postingId)).toBe(true);
  });

  test("a task that succeeds on a later try ends done with one score", async () => {
    addProfile();
    const postingId = addScorable();
    const claude = claudeStub(new Error("The network is down."), answer());
    queueOnly(postingId);

    await tickAt(claude, 0);
    await tickAt(claude, 1);

    expect(scoreTask()).toMatchObject({ status: "done", attempts: 2 });
    expect(scores()).toHaveLength(1);
  });
});
