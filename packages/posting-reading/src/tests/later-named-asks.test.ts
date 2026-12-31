import type { SuggestedPostingAsk } from "@job-finder/database/suggested-skill-name-queries";
import { describe, expect, test } from "vitest";
import { laterNamedAsks } from "../later-named-asks.ts";
import type { Skill } from "../skill-list.ts";

const LIST: readonly Skill[] = [
  { name: "vendor management", meaning: "working with suppliers" },
  {
    name: "localization",
    meaning: "making software fit other languages",
    suggestedAs: ["translation work"],
  },
];

const OLDER = "2026-12-09T12:00:00.000Z";
const NEWER = "2026-12-16T12:00:00.000Z";

function row(
  suggestedName: string,
  facts: Partial<SuggestedPostingAsk> = {},
): SuggestedPostingAsk {
  return {
    postingId: 4,
    kind: "people",
    name: "supplier talks",
    label: "preferred",
    quotes: '["Talk to suppliers."]',
    askId: 30,
    suggestionId: 1,
    suggestedName,
    suggestedAt: OLDER,
    ...facts,
  };
}

function namesOf(rows: readonly SuggestedPostingAsk[]): string[] {
  return laterNamedAsks(rows, LIST).map(({ name }) => name);
}

describe("laterNamedAsks", () => {
  test("gives the ask under the list's name, with its own posting, kind, label and quotes", () => {
    expect(laterNamedAsks([row("vendor management")], LIST)).toEqual([
      {
        postingId: 4,
        kind: "people",
        name: "vendor management",
        label: "preferred",
        quotes: '["Talk to suppliers."]',
      },
    ]);
  });

  test.each([
    ["Vendor Management", "vendor management"],
    ["  vendor management  ", "vendor management"],
    ["translation work", "localization"],
    [" Translation Work ", "localization"],
  ])("counts the suggestion %j under %j", (suggested, listed) => {
    expect(namesOf([row(suggested)])).toEqual([listed]);
  });

  test("leaves out an ask whose suggestion has no name of the list", () => {
    expect(namesOf([row("vendor care")])).toEqual([]);
  });

  test("takes the newest of two suggestions that led to two names", () => {
    const older = row("vendor management", { suggestionId: 2 });
    const newer = row("localization", { suggestedAt: NEWER });

    expect(namesOf([older, newer])).toEqual(["localization"]);
    expect(namesOf([newer, older])).toEqual(["localization"]);
  });

  test("takes the higher id of two suggestions of one time", () => {
    const first = row("vendor management", { suggestionId: 1 });
    const second = row("localization", { suggestionId: 2 });

    expect(namesOf([first, second])).toEqual(["localization"]);
    expect(namesOf([second, first])).toEqual(["localization"]);
  });

  test("keeps the older name when a newer suggestion led to none", () => {
    const older = row("vendor management");
    const newer = row("vendor care", { suggestionId: 2, suggestedAt: NEWER });

    expect(namesOf([older, newer])).toEqual(["vendor management"]);
  });

  test("gives each ask once, in the order given", () => {
    const rows = [
      row("vendor management", { askId: 31, postingId: 5 }),
      row("vendor management", { askId: 31, postingId: 5, suggestionId: 2 }),
      row("localization", { askId: 30 }),
    ];

    expect(
      laterNamedAsks(rows, LIST).map(({ postingId, name }) => [
        postingId,
        name,
      ]),
    ).toEqual([
      [5, "vendor management"],
      [4, "localization"],
    ]);
  });
});
