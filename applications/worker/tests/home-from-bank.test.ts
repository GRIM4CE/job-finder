import { joinedText } from "@job-finder/anthropic-client/message-content";
import path from "node:path";
import { saveBankSource } from "@job-finder/database/bank-source-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { pullResumeBank } from "@job-finder/portfolio-client/pull-resume-bank";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createScorePosting } from "../score-posting-handler.ts";
import { handlerWith, readPosting, typesafe } from "./agency-state.ts";
import { FIXTURE_BANK, storeBank } from "./bank-state.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  NOW,
} from "./listing-state.ts";

// An invented home, not the owner's.
const STAND_IN = { city: "Columbus", region: "Ohio", countryCode: "US" };
const REPUBLISHED_BANK = path.join(
  path.dirname(FIXTURE_BANK),
  "republished-resume.json",
);
const SCORE = {
  ruledOut: [],
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
  summary: "Own the editor.",
  summarySections: { theCompany: [], theJob: [], payAndBenefits: [] },
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
}

// A version saved while Profile still asked for a home.
function addProfileWithTypedHome(): void {
  database
    .prepare(
      `INSERT INTO profile_version (body, home_city, home_country, created_at)
       VALUES ('Ten years.', 'Shelbyville', 'Canada', ?)`,
    )
    .run(NOW.toISOString());
}

function locationVerdicts(): unknown[] {
  return database
    .prepare(
      "SELECT profile_version_id, outcome, reason FROM filter_verdict WHERE rule = 'location' ORDER BY id",
    )
    .all();
}

function locationRequests(jev: ReturnType<typeof typesafe>) {
  return jev.asks.mock.calls
    .filter(([, feature]) => feature === "location_check")
    .map(([request]) => request);
}

async function filter(
  postingId: number,
  jev: ReturnType<typeof typesafe> = typesafe(),
): Promise<void> {
  await handlerWith(jev)(database, NOW, { postingId });
}

async function scoringPrompt(): Promise<string> {
  const claude = claudeStub(claudeAnswer(SCORE));
  await createScorePosting({
    createClaudeClient: claude.createClaudeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  })(database, NOW, { postingId: readPosting(database) });
  return joinedText(claude.create.mock.calls[0][0].messages[0].content);
}

describe("the location check's home", () => {
  test("is the newest bank copy's, region included, with the in-person question as tested and no city typed in an old profile version", async () => {
    addProfileWithTypedHome();
    storeBank(database, STAND_IN);
    storeBank(database, undefined, "1.1.0");
    const jev = typesafe();

    await filter(readPosting(database), jev);

    const [request] = locationRequests(jev);
    expect(request.state).toMatchObject({
      home: { city: "Springfield", region: "IL", country: "United States" },
    });
    expect(request.questions.in_person_reachable.instructions).toBe(
      "Could someone who lives in `home.city`, `home.region`, `home.country` do the in-person work in `listing` without moving?",
    );
    expect(JSON.stringify(request)).not.toContain("Shelbyville");
  });

  test.each([
    ["no copy of the bank", () => undefined],
    [
      "a copy with no country",
      () => {
        storeBank(database, { ...STAND_IN, countryCode: "" });
      },
    ],
  ])(
    "is unknown with %s, so a listing only for another country passes with no call",
    async (_name, arrange) => {
      arrange();
      addProfileWithTypedHome();
      const jev = typesafe();

      await filter(
        readPosting(database, { locationText: "Germany only" }),
        jev,
      );

      expect(locationVerdicts()).toMatchObject([
        { outcome: "pass", reason: "No home in the resume bank." },
      ]);
      expect(locationRequests(jev)).toEqual([]);
      // The two calls are the agency and contract checks.
      expect(jev.asks).toHaveBeenCalledTimes(2);
    },
  );

  test("is checked against with a bank and no profile version", async () => {
    storeBank(database);
    const jev = typesafe();

    await filter(readPosting(database, { locationText: "Germany only" }), jev);

    expect(locationRequests(jev)).toHaveLength(1);
    expect(locationVerdicts()).toMatchObject([
      { profile_version_id: null, outcome: "filtered" },
    ]);
  });
});

describe("a newer bank copy", () => {
  test("adds no filter or score task", async () => {
    storeBank(database);
    addProfile();
    await filter(readPosting(database, { locationText: "Germany only" }));
    await filter(readPosting(database));
    database.prepare("DELETE FROM task").run();
    saveBankSource(database, "https://example.com/resume.json", "2026-12-01");

    const pulled = await pullResumeBank(
      database,
      {
        PORTFOLIO_CLIENT: "fake",
        PORTFOLIO_FAKE_FILE_PATH: REPUBLISHED_BANK,
      },
      NOW,
    );

    expect(pulled).toMatchObject({ kind: "added", version: "1.1.0" });
    expect(database.prepare("SELECT kind FROM task").all()).toEqual([
      { kind: "rate_bullets" },
    ]);
  });
});

describe("the score's home", () => {
  test("is the newest bank copy's, in the profile block", async () => {
    addProfile();
    storeBank(database, STAND_IN);
    storeBank(database, undefined, "1.1.0");

    const prompt = await scoringPrompt();

    expect(prompt).toContain(
      "\nHome: Springfield, IL, United States\n</profile>",
    );
    expect(prompt).not.toContain("Columbus");
  });

  test("has no line with no copy of the bank", async () => {
    addProfileWithTypedHome();

    const prompt = await scoringPrompt();

    expect(prompt).not.toContain("Home:");
  });
});
