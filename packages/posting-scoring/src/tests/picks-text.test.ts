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
