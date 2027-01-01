import { joinedText } from "@job-finder/anthropic-client/message-content";
import type { Database } from "@job-finder/database/database-connection";
import {
  insertDeepRead,
  type Knockout,
  type NewAsk,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { insertKnockoutCheck } from "@job-finder/database/knockout-check-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createScorePosting } from "../score-posting-handler.ts";
import { scoringReadOf } from "../scoring-read.ts";
import { storeBank } from "./bank-state.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
} from "./listing-state.ts";

// Its work starts in January 2018 and its degree is in graphic design.
const DESCRIPTION = "Build the editor.";
const SCORE = {
  ruledOut: [],
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
  summary: "Own the editor.",
  summarySections: { theCompany: [], theJob: [], payAndBenefits: [] },
};

function ask(
  name: string,
  label: NewAsk["label"],
  kind: NewAsk["kind"] = "technology",
): NewAsk {
  return { name, label, kind, isOther: false, quotes: [] };
}

const ASKS: readonly NewAsk[] = [
  ask("React", "required"),
  ask("Sass", "preferred"),
  ask("mentoring", "required", "people"),
  ask("TypeScript", "critical"),
  ask("Docker", "mentioned"),
  ask("React", "required"),
  ask("testing", "critical", "duty"),
];
const YEARS: Knockout = {
  kind: "years",
  asked: "five years of experience",
  minimumYears: 5,
  quote: "Five years of experience are required.",
};
const DEGREE: Knockout = {
  kind: "degree",
  asked: "CS degree",
  minimumYears: null,
  quote: "A degree in computer science is required.",
};
const LICENSE: Knockout = {
  kind: "other",
  asked: "harbor pilot license",
  minimumYears: null,
  quote: "A harbor pilot license is required.",
};
const SHIFTS: Knockout = {
  kind: "other",
  asked: "weekend shifts",
  minimumYears: null,
  quote: "Weekend shifts are required.",
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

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
  return postingId;
}

function readOf(postingId: number) {
  return {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: postingTextHash(DESCRIPTION),
    createdAt: NOW.toISOString(),
  };
}

function addDoneRead(
  postingId: number,
  knockouts: readonly Knockout[],
  asks: readonly NewAsk[] = ASKS,
  check: KnockoutCheck | undefined = undefined,
): void {
  insertDeepRead(database, {
    ...readOf(postingId),
    state: "done",
    isAiFocused: false,
    knockouts,
    instructions: [],
    asks,
  });
  if (check !== undefined) {
    insertKnockoutCheck(database, { ...readOf(postingId), ...check });
  }
}

async function promptFor(postingId: number): Promise<string> {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
  const claude = claudeStub(claudeAnswer(SCORE));
  await createScorePosting({
    createClaudeClient: claude.createClaudeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  })(database, NOW, { postingId });
  return joinedText(claude.create.mock.calls[0][0].messages[0].content);
}

describe("scoringReadOf", () => {
  test("sorts the technologies by label, Critical first under required, and keeps a name once", () => {
    const postingId = addPosting();
    addDoneRead(postingId, []);

    expect(scoringReadOf(database, postingId, NOW)).toMatchObject({
      required: ["TypeScript", "React"],
      preferred: ["Sass"],
      mentioned: ["Docker"],
      mustHave: [],
      notSettled: [],
      settled: [],
    });
  });

  test("compares the knockouts with the newest bank, and lists only years and degree as must-haves", () => {
    storeBank(database);
    const postingId = addPosting();
    addDoneRead(postingId, [YEARS, DEGREE, LICENSE, SHIFTS], [], {
      kinds: [],
      settled: [3],
    });

    expect(scoringReadOf(database, postingId, NOW)).toMatchObject({
      mustHave: ["five years of experience", "CS degree"],
      notSettled: ["CS degree", "Harbor pilot license"],
      settled: ["five years of experience", "weekend shifts"],
    });
  });

  test("settles neither years nor a degree with no bank, and words what only the check found", () => {
    const postingId = addPosting();
    addDoneRead(postingId, [YEARS], [], {
      kinds: ["degree"],
      settled: [],
    });

    expect(scoringReadOf(database, postingId, NOW)).toMatchObject({
      notSettled: ["5+ years", "Degree"],
      settled: [],
    });
  });

  test.each(["failed", "too_short", "over_budget", undefined] as const)(
    "is undefined for a posting whose read is %s",
    (state) => {
      const postingId = addPosting();
      if (state === "failed") {
        insertDeepRead(database, {
          ...readOf(postingId),
          state,
          lastError: "Why.",
        });
      } else if (state !== undefined) {
        insertDeepRead(database, { ...readOf(postingId), state });
      }

      expect(scoringReadOf(database, postingId, NOW)).toBeUndefined();
    },
  );
});

describe("the score's prompt", () => {
  test("ends with the block of the posting's read", async () => {
    storeBank(database);
    const postingId = addPosting();
    addDoneRead(postingId, [YEARS, DEGREE]);

    expect(await promptFor(postingId)).toContain(
      [
        "</posting>",
        "",
        "<read>",
        "Required technologies: TypeScript, React",
        "Preferred technologies: Sass",
        "Only mentioned: Docker",
        "Must have: five years of experience; CS degree",
        "Not settled: CS degree",
        "Settled: five years of experience",
        "</read>",
      ].join("\n"),
    );
  });

  test("holds no block for a posting without a finished read", async () => {
    const postingId = addPosting();
    insertDeepRead(database, { ...readOf(postingId), state: "over_budget" });

    const prompt = await promptFor(postingId);

    expect(prompt).not.toContain("<read>");
    expect(prompt).toMatch(/<\/posting>$/);
  });
});
