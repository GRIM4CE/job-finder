import { describe, expect, test } from "vitest";
import {
  choicePartsOf,
  FILTER_LINE_WORDS,
  filterNumberOf,
  jobsLeftOf,
  NO_MATCH_TEXT,
  shownFiltersOf,
} from "../profile-filters.ts";
import { type BoardSkill, tileBoardOf } from "../tile-board.ts";

const idsBetween = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, place) => first + place);

const COUNTED = idsBetween(1, 30);

// In the set's order, with the jobs each holds.
const HELD = [
  { row: "kind", name: "Frontend", ids: idsBetween(1, 12) },
  { row: "kind", name: "Design systems", ids: idsBetween(11, 20) },
  { row: "kind", name: "Mobile", ids: idsBetween(1, 9) },
  { row: "industry", name: "Health", ids: idsBetween(5, 16) },
  { row: "industry", name: "Music", ids: idsBetween(21, 30) },
] as const;

const FRONTEND = "kind:Frontend";
const SYSTEMS = "kind:Design systems";
const HEALTH = "industry:Health";
const MUSIC = "industry:Music";

const SHOWN = shownFiltersOf(
  HELD.map(({ row, name }) => ({ row, name })),
  new Map(
    COUNTED.map((id) => [
      id,
      HELD.flatMap(({ ids }, index) =>
        (ids as readonly number[]).includes(id) ? [index + 1] : [],
      ),
    ]),
  ),
  COUNTED,
);

// The jobs left and the number on each filter that shows.
function choiceOf(...keys: readonly string[]) {
  const pressed = new Set(keys);
  return {
    left: jobsLeftOf(SHOWN, pressed, COUNTED),
    numbers: Object.fromEntries(
      SHOWN.map((filter) => [
        filter.name,
        filterNumberOf(filter, SHOWN, pressed),
      ]),
    ),
  };
}

describe("the filters that show", () => {
  test("are those with 10 jobs or more, in the set's order, not one with 9", () => {
    expect(SHOWN.map(({ key }) => key)).toEqual([
      FRONTEND,
      SYSTEMS,
      HEALTH,
      MUSIC,
    ]);
    expect(SHOWN.map(({ postingIds }) => postingIds.length)).toEqual([
      12, 10, 12, 10,
    ]);
  });

  test("count only counted jobs", () => {
    const shown = shownFiltersOf(
      [{ row: "kind", name: "Frontend" }],
      new Map(idsBetween(1, 10).map((id) => [id, [1]])),
      idsBetween(2, 30),
    );

    expect(shown).toEqual([]);
  });
});

describe("a choice of filters", () => {
  test("with none pressed leaves every job, and each filter its own count", () => {
    expect(choiceOf()).toEqual({
      left: COUNTED,
      numbers: {
        Frontend: 12,
        "Design systems": 10,
        Health: 12,
        Music: 10,
      },
    });
  });

  test("with two in one row leaves the jobs of either, and that row's numbers", () => {
    expect(choiceOf(FRONTEND, SYSTEMS)).toEqual({
      left: idsBetween(1, 20),
      numbers: { Frontend: 12, "Design systems": 10, Health: 12, Music: 0 },
    });
  });

  test("with one in each row leaves the jobs of both, and numbers each by the other row", () => {
    expect(choiceOf(SYSTEMS, HEALTH)).toEqual({
      left: idsBetween(11, 16),
      numbers: { Frontend: 8, "Design systems": 6, Health: 6, Music: 0 },
    });
  });

  test("can leave no job", () => {
    expect(choiceOf(FRONTEND, MUSIC)).toEqual({
      left: [],
      numbers: { Frontend: 0, "Design systems": 0, Health: 8, Music: 0 },
    });
  });

  test("takes no notice of a press on a filter that does not show", () => {
    expect(choiceOf("kind:Mobile").left).toEqual(COUNTED);
  });

  test("is always a union of the parts", () => {
    const parts = choicePartsOf(SHOWN, COUNTED);

    expect(parts).toHaveLength(9);
    for (const keys of [[], [FRONTEND], [MUSIC], [SYSTEMS, HEALTH, MUSIC]]) {
      const left = new Set(choiceOf(...keys).left);
      const held = parts.filter((part) =>
        [...part].every((id) => left.has(id)),
      );
      expect(new Set(held.flatMap((part) => [...part]))).toEqual(left);
    }
  });
});

describe("the tiles of the jobs left", () => {
  const skillOf = (name: string, ids: readonly number[]): BoardSkill => ({
    key: name,
    name,
    group: "technology",
    asks: ids.map((postingId) => ({ postingId })),
  });
  // Two that Frontend's jobs ask for, and two that Music's do.
  const SKILLS = [
    skillOf("React", idsBetween(1, 12)),
    skillOf("Figma", [1]),
    skillOf("Audio", idsBetween(21, 30)),
    skillOf("MIDI", [21]),
  ];
  const namesLeftBy = (key: string, isShowingEverything: boolean) =>
    tileBoardOf(
      SKILLS,
      jobsLeftOf(SHOWN, new Set([key]), COUNTED),
      isShowingEverything,
    ).groups.flatMap(({ large, small }) =>
      [...large, ...small].map(({ name }) => name),
    );

  test("leave out a skill that none of them asks for, also with everything shown", () => {
    expect(namesLeftBy(FRONTEND, false)).toEqual(["React"]);
    expect(namesLeftBy(FRONTEND, true)).toEqual(["React", "Figma"]);
    expect(namesLeftBy(MUSIC, true)).toEqual(["Audio", "MIDI"]);
  });

  test("are no group and no tile with no job left", () => {
    expect(tileBoardOf(SKILLS, [], true)).toEqual({
      countedCount: 0,
      groups: [],
      hasSmallTiles: false,
    });
  });
});

test("the words of the lines are the ones decided", () => {
  expect(FILTER_LINE_WORDS).toEqual({
    being_made: "Your filters are being worked out.",
    failed: "Your filters could not be worked out.",
  });
  expect(NO_MATCH_TEXT).toBe("No jobs match these filters.");
});
