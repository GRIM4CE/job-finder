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

describe("readPicks, the level, the office days and the salary looked for", () => {
  function picksOfForm(name: string, value: string) {
    return readPicks(formOf([[name, value]]));
  }

  test("reads each from its own name, and cleans the levels as any list", () => {
    const formData = formOf([
      ["levelsWanted", " Senior "],
      ["levelsWanted", "senior"],
      ["levelsWanted", "Staff"],
      ["mostOfficeDays", "2"],
      ["targetSalary", "$140,000"],
    ]);

    expect(readPicks(formData)).toStrictEqual({
      ...NO_PICKS,
      levelsWanted: ["Senior", "Staff"],
      mostOfficeDays: 2,
      targetSalaryCents: 14_000_000,
    });
  });

  test("leaves each key out when its field is empty", () => {
    const formData = formOf([
      ["levelsWanted", "  "],
      ["mostOfficeDays", ""],
      ["targetSalary", "  "],
    ]);

    expect(readPicks(formData)).toStrictEqual(NO_PICKS);
  });

  test.each(["6", "-1", "2.5", "02", "two"])(
    "leaves the office days out for %s, which is not an option",
    (days) => {
      expect(picksOfForm("mostOfficeDays", days)).toStrictEqual(NO_PICKS);
    },
  );

  test("reads Remote only as 0, and 5 days as 5", () => {
    expect(picksOfForm("mostOfficeDays", "0").mostOfficeDays).toBe(0);
    expect(picksOfForm("mostOfficeDays", "5").mostOfficeDays).toBe(5);
  });

  test("leaves the salary looked for out when it cannot be read", () => {
    expect(picksOfForm("targetSalary", "120k")).toStrictEqual(NO_PICKS);
  });

  test("keeps a salary looked for that is under the lowest one", () => {
    const formData = formOf([
      ["minimumSalary", "$150,000"],
      ["targetSalary", "$100,000"],
    ]);

    expect(readPicks(formData).targetSalaryCents).toBe(10_000_000);
  });
});
