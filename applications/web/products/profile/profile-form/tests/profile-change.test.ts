import type { ProfilePicks } from "@job-finder/database/profile-picks";
import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";
import { describe, expect, test } from "vitest";
import { isProfileUnchanged, type ProfileValues } from "../profile-change";

const SALARY_CENTS = 15_000_000;

const LATEST: ProfileVersionRow = {
  id: 1,
  body: "What I do\nWhat I want",
  minimum_salary_cents: SALARY_CENTS,
  home_city: "Springfield",
  home_country: "United States",
  picks: null,
  created_at: "2026-12-12T08:00:00.000Z",
};

const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

const PICKS: ProfilePicks = {
  ...NO_PICKS,
  rolesWanted: ["Frontend", "Design systems"],
  technologiesRuledOut: ["Java"],
};

const PICKED: ProfileVersionRow = { ...LATEST, picks: JSON.stringify(PICKS) };

const SAME: ProfileValues = {
  body: "What I do\nWhat I want",
  minimumSalaryCents: SALARY_CENTS,
  picks: NO_PICKS,
};

const EMPTY: ProfileValues = {
  body: "",
  minimumSalaryCents: undefined,
  picks: NO_PICKS,
};

describe("with a saved version", () => {
  test("equal values are unchanged", () => {
    expect(isProfileUnchanged(LATEST, SAME)).toBe(true);
  });

  test("a home typed into the latest version is not compared", () => {
    const typed = { ...LATEST, home_city: "Shelbyville", home_country: null };

    expect(isProfileUnchanged(typed, SAME)).toBe(true);
    expect(isProfileUnchanged(LATEST, SAME)).toBe(true);
  });

  test("line endings do not count", () => {
    expect(
      isProfileUnchanged(LATEST, { ...SAME, body: "What I do\r\nWhat I want" }),
    ).toBe(true);
    expect(
      isProfileUnchanged({ ...LATEST, body: "What I do\r\nWhat I want" }, SAME),
    ).toBe(true);
  });

  test("none is the same as empty", () => {
    const bare = { ...LATEST, minimum_salary_cents: null };
    expect(
      isProfileUnchanged(bare, { ...SAME, minimumSalaryCents: undefined }),
    ).toBe(true);
  });

  test("a difference in any one field is a change", () => {
    expect(isProfileUnchanged(LATEST, { ...SAME, body: "Another text" })).toBe(
      false,
    );
    expect(
      isProfileUnchanged(LATEST, { ...SAME, body: " What I do\nWhat I want" }),
    ).toBe(false);
    expect(
      isProfileUnchanged(LATEST, { ...SAME, minimumSalaryCents: 16_000_000 }),
    ).toBe(false);
    expect(
      isProfileUnchanged(LATEST, { ...SAME, minimumSalaryCents: undefined }),
    ).toBe(false);
  });
});

describe("the picks", () => {
  test("a version with no picks counts as one whose lists are all empty", () => {
    const empty = { ...LATEST, picks: JSON.stringify(NO_PICKS) };

    expect(isProfileUnchanged(LATEST, SAME)).toBe(true);
    expect(isProfileUnchanged(empty, SAME)).toBe(true);
  });

  test("the same entries in the same order are unchanged", () => {
    expect(isProfileUnchanged(PICKED, { ...SAME, picks: PICKS })).toBe(true);
  });

  test.each<[keyof ProfilePicks]>([
    ["rolesWanted"],
    ["rolesRuledOut"],
    ["industriesPreferred"],
    ["industriesRuledOut"],
    ["technologiesWanted"],
    ["technologiesRuledOut"],
  ])("an entry added to %s is a change", (key) => {
    const picks = { ...PICKS, [key]: [...PICKS[key], "Another"] };

    expect(isProfileUnchanged(PICKED, { ...SAME, picks })).toBe(false);
    expect(
      isProfileUnchanged(LATEST, {
        ...SAME,
        picks: { ...NO_PICKS, [key]: ["Another"] },
      }),
    ).toBe(false);
  });

  test("an entry removed is a change", () => {
    expect(isProfileUnchanged(PICKED, SAME)).toBe(false);
  });

  test("the same entries in another order are a change", () => {
    const picks = { ...PICKS, rolesWanted: ["Design systems", "Frontend"] };

    expect(isProfileUnchanged(PICKED, { ...SAME, picks })).toBe(false);
  });

  test("an entry alone is a change with no saved version", () => {
    expect(isProfileUnchanged(undefined, { ...EMPTY, picks: PICKS })).toBe(
      false,
    );
  });
});

describe("with no saved version", () => {
  test("two empty fields are unchanged", () => {
    expect(isProfileUnchanged(undefined, EMPTY)).toBe(true);
  });

  test("any one field filled is a change", () => {
    expect(isProfileUnchanged(undefined, { ...EMPTY, body: "Text" })).toBe(
      false,
    );
    expect(isProfileUnchanged(undefined, { ...EMPTY, body: "   " })).toBe(
      false,
    );
    expect(isProfileUnchanged(undefined, { ...EMPTY, body: "\n" })).toBe(false);
    expect(
      isProfileUnchanged(undefined, { ...EMPTY, minimumSalaryCents: 0 }),
    ).toBe(false);
  });
});
