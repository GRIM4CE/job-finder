import { describe, expect, test } from "vitest";
import { readPicks } from "../read-picks";

const NO_PICKS = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

function formOf(
  values: readonly (readonly [name: string, value: string])[],
): FormData {
  const formData = new FormData();
  for (const [name, value] of values) {
    formData.append(name, value);
  }
  return formData;
}

function rolesWantedOf(entries: readonly string[]): readonly string[] {
  return readPicks(
    formOf(entries.map((entry) => ["rolesWanted", entry] as const)),
  ).rolesWanted;
}

describe("readPicks", () => {
  test("reads each list from its own name, in the order sent", () => {
    const formData = formOf([
      ["rolesWanted", "Frontend"],
      ["rolesRuledOut", "Mostly backend"],
      ["industriesPreferred", "Education"],
      ["industriesRuledOut", "Gambling"],
      ["technologiesWanted", "Vue"],
      ["technologiesRuledOut", "Java"],
      ["rolesWanted", "Design systems"],
    ]);

    expect(readPicks(formData)).toEqual({
      rolesWanted: ["Frontend", "Design systems"],
      rolesRuledOut: ["Mostly backend"],
      industriesPreferred: ["Education"],
      industriesRuledOut: ["Gambling"],
      technologiesWanted: ["Vue"],
      technologiesRuledOut: ["Java"],
    });
  });

  test("gives empty lists for a form with none", () => {
    expect(readPicks(formOf([["body", "Text"]]))).toEqual(NO_PICKS);
  });

  test("keeps the same entry in Want and in Rule out, as typed", () => {
    const picks = readPicks(
      formOf([
        ["technologiesWanted", "Java"],
        ["technologiesRuledOut", "Java"],
      ]),
    );

    expect(picks.technologiesWanted).toEqual(["Java"]);
    expect(picks.technologiesRuledOut).toEqual(["Java"]);
  });

  test("trims each entry", () => {
    expect(rolesWantedOf(["  Frontend \n"])).toEqual(["Frontend"]);
  });

  test("drops an empty entry", () => {
    expect(rolesWantedOf(["", "  ", "Frontend"])).toEqual(["Frontend"]);
  });

  test("drops a repeated entry in any letter case, and keeps the first", () => {
    expect(rolesWantedOf(["Frontend", "frontend", " FRONTEND "])).toEqual([
      "Frontend",
    ]);
  });

  test("drops an entry of 61 characters and keeps one of 60", () => {
    const longest = "a".repeat(60);

    expect(rolesWantedOf(["b".repeat(61), longest])).toEqual([longest]);
  });

  test("drops a twenty-first entry and any after it", () => {
    const entries = Array.from(
      { length: 22 },
      (_value, index) => `Entry ${String(index + 1)}`,
    );

    expect(rolesWantedOf(entries)).toEqual(entries.slice(0, 20));
  });
});
