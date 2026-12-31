import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { describe, expect, test } from "vitest";
import { profileTextOf } from "../profile-text.ts";
import { SMALL_BANK_FACTS, smallBank } from "./invented-bank.ts";

const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

describe("profileTextOf", () => {
  test("gives the picks, an empty line and the facts of the resume", () => {
    expect(
      profileTextOf({ ...NO_PICKS, rolesWanted: ["Frontend"] }, smallBank()),
    ).toBe(
      [
        "WHAT THE OWNER WANTS, picked by the owner",
        "",
        "Kinds of role wanted: Frontend",
        "",
        ...SMALL_BANK_FACTS,
      ].join("\n"),
    );
  });

  test("gives the facts alone with nothing picked", () => {
    expect(profileTextOf(NO_PICKS, smallBank())).toBe(
      SMALL_BANK_FACTS.join("\n"),
    );
  });
});
