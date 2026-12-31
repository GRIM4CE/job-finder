import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { describe, expect, test } from "vitest";
import { picksText } from "../picks-text.ts";

const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend", "Design systems"],
  rolesRuledOut: ["Mostly backend", "Native mobile"],
  industriesPreferred: ["Education", "Health"],
  industriesRuledOut: ["Gambling", "Adtech"],
  technologiesWanted: ["Vue", "React", "TypeScript"],
  technologiesRuledOut: ["Java", "C#"],
};

const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

describe("picksText", () => {
  test("gives the heading, an empty line and a line for each list", () => {
    expect(picksText(PICKS)).toBe(
      `WHAT THE OWNER WANTS, picked by the owner

Kinds of role wanted: Frontend; Design systems
Kinds of role that rule a job out: Mostly backend; Native mobile
Industries preferred: Education; Health
Industries that rule a job out: Gambling; Adtech
Technologies wanted: Vue; React; TypeScript
Technologies that rule a job out when the work is mainly in them: Java; C#`,
    );
  });

  test("leaves out the line of a list with no entry", () => {
    expect(
      picksText({
        ...NO_PICKS,
        industriesRuledOut: ["Gambling"],
        rolesWanted: ["Frontend"],
      }),
    ).toBe(
      `WHAT THE OWNER WANTS, picked by the owner

Kinds of role wanted: Frontend
Industries that rule a job out: Gambling`,
    );
  });

  test("is empty, with no heading, for picks with no entry at all", () => {
    expect(picksText(NO_PICKS)).toBe("");
  });
});

describe("picksText, the level, the office days and the salary looked for", () => {
  const TARGET_LINE =
    "Yearly salary the owner is looking for: $140,000. A job that pays less, but at least the minimum below, is still open to them.";

  function textOf(...lines: readonly string[]): string {
    return ["WHAT THE OWNER WANTS, picked by the owner", "", ...lines].join(
      "\n",
    );
  }

  test("gives the level after the roles that rule a job out, and the other two last", () => {
    const text = picksText({
      ...PICKS,
      levelsWanted: ["Senior", "Staff"],
      mostOfficeDays: 2,
      targetSalaryCents: 14_000_000,
    });

    expect(text).toBe(
      textOf(
        "Kinds of role wanted: Frontend; Design systems",
        "Kinds of role that rule a job out: Mostly backend; Native mobile",
        "Level wanted: Senior; Staff",
        "Industries preferred: Education; Health",
        "Industries that rule a job out: Gambling; Adtech",
        "Technologies wanted: Vue; React; TypeScript",
        "Technologies that rule a job out when the work is mainly in them: Java; C#",
        "Most office days a week: 2. More rules a job out.",
        TARGET_LINE,
      ),
    );
  });

  test.each<[string, Partial<ProfilePicks>, string]>([
    ["a level", { levelsWanted: ["Senior"] }, "Level wanted: Senior"],
    [
      "0 office days",
      { mostOfficeDays: 0 },
      "Most office days a week: 0. More rules a job out.",
    ],
    ["a salary looked for", { targetSalaryCents: 14_000_000 }, TARGET_LINE],
  ])("gives the heading and one line for %s alone", (_name, picks, line) => {
    expect(picksText({ ...NO_PICKS, ...picks })).toBe(textOf(line));
  });

  test("gives no line for a level list with no entry", () => {
    expect(picksText({ ...NO_PICKS, levelsWanted: [] })).toBe("");
  });
});
