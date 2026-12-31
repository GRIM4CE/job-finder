import type {
  BuiltResume,
  BuiltResumeBullet,
  Tweak,
} from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { type ResumeGaps, resumeGapsOf } from "../resume-gaps";
import { askOf, builtOf, rowOf } from "./built-resume";

const NOW = new Date("2026-12-23T12:00:00.000Z");

function graded(gaps: ResumeGaps) {
  if (gaps.grade === null) {
    throw new Error("The resume has no grade.");
  }
  return gaps;
}

function gapsOf(built: BuiltResume) {
  return graded(resumeGapsOf(built, NOW, "UTC")).groups.flatMap(
    (group) => group.gaps,
  );
}

describe("the top of the card", () => {
  test.each([
    ["A", "good"],
    ["B", "middling"],
    ["C", "middling"],
    ["D", "bad"],
  ] as const)("shows %s in the %s tone", (grade, tone) => {
    const gaps = graded(resumeGapsOf(builtOf({ grade }), NOW, "UTC"));

    expect(gaps).toMatchObject({ grade, tone });
  });

  test.each([
    ["3.1.0", "3.1"],
    ["3.1.2", "3.1.2"],
    ["3.0.0", "3.0"],
    ["1.1.10", "1.1.10"],
  ])("writes bank %s as %s", (bankVersion, written) => {
    const gaps = graded(resumeGapsOf(builtOf({ bankVersion }), NOW, "UTC"));

    expect(gaps.gradedText).toBe(`Graded Dec 20, on bank ${written}.`);
  });

  test.each([
    ["2026-12-23T01:00:00.000Z", "UTC", "today"],
    ["2026-12-22T23:00:00.000Z", "UTC", "yesterday"],
    ["2026-12-21T02:00:00.000Z", "UTC", "Dec 21"],
  ])("says the day of %s in %s as %s", (finishedAt, zone, day) => {
    const built = builtOf({ finished_at: finishedAt });

    expect(graded(resumeGapsOf(built, NOW, zone)).gradedText).toBe(
      `Graded ${day}, on bank 3.1.`,
    );
  });

  test("has nothing but the lack of a grade for a resume with none", () => {
    const built = builtOf({ grade: null, asks: [askOf(1, "none")] });

    expect(resumeGapsOf(built, NOW, "UTC")).toEqual({
      grade: null,
      text: "Not graded yet.",
    });
  });
});

function groupsOf(built: BuiltResume) {
  return graded(resumeGapsOf(built, NOW, "UTC"));
}

describe("the groups", () => {
  test("are by label, heaviest first, each with its count and the missing in the read's order", () => {
    const built = builtOf({
      asks: [
        askOf(4, "none", { label: "preferred" }),
        askOf(3, "proven", { label: "critical" }),
        askOf(2, "soft", { label: "critical", position: 9 }),
        askOf(1, "none", { label: "critical", position: 5 }),
        askOf(5, "none", { label: "required", kind: "duty" }),
        askOf(6, "skills_only", { label: "required" }),
      ],
    });

    const { groups, emptyText } = groupsOf(built);

    expect(
      groups.map(({ label, strength, countText, gaps }) => [
        label,
        strength,
        countText,
        gaps.map(({ askId, name, kind }) => [askId, name, kind]),
      ]),
    ).toEqual([
      [
        "Critical",
        "strong",
        "2 missing",
        [
          [1, "Tool 1", "technology"],
          [2, "Tool 2", "technology"],
        ],
      ],
      [
        "Required",
        "middle",
        "2 missing",
        [
          [5, "Tool 5", "skill"],
          [6, "Tool 6", "technology"],
        ],
      ],
      ["Preferred", "pale", "1 missing", [[4, "Tool 4", "technology"]]],
    ]);
    expect(emptyText).toBeUndefined();
  });

  test("are only those with something missing", () => {
    const built = builtOf({
      asks: [
        askOf(1, "proven", { label: "critical" }),
        askOf(2, "none"),
        askOf(3, "proven", { label: "preferred" }),
      ],
    });

    const { groups, emptyText } = groupsOf(built);

    expect(groups).toMatchObject([
      { label: "Required", countText: "1 missing", gaps: [{ askId: 2 }] },
    ]);
    expect(emptyText).toBeUndefined();
  });

  test("give way to Nothing is missing when nothing is", () => {
    const built = builtOf({ asks: [askOf(1, "proven")] });

    expect(groupsOf(built)).toMatchObject({
      groups: [],
      emptyText: "Nothing is missing.",
    });
  });
});

describe("an entry", () => {
  test.each(["none", "soft"] as const)(
    "of a %s ask is its name, with no line under it",
    (coverage) => {
      expect(gapsOf(builtOf({ asks: [askOf(1, coverage)] }))).toEqual([
        { askId: 1, name: "Tool 1", kind: "technology", note: undefined },
      ]);
    },
  );

  test.each([
    ["technology", "technology"],
    ["duty", "skill"],
    ["people", "skill"],
  ] as const)(
    "of a %s ask in skills only has a %s dot and says so",
    (kind, dotKind) => {
      const built = builtOf({
        asks: [askOf(1, "skills_only", { kind })],
        bullets: [rowOf(7, "missed", 1, { match: "touches" })],
      });

      expect(gapsOf(built)).toMatchObject([
        { kind: dotKind, note: "Shown in skills only" },
      ]);
    },
  );

  test("names its ask as it is shown, one a condition would replace too", () => {
    const built = builtOf({
      asks: [
        askOf(1, "none", { name: "professional experience", kind: "duty" }),
      ],
    });

    expect(gapsOf(built)).toMatchObject([{ name: "Professional experience" }]);
  });
});

describe("the closest bullet", () => {
  const asks = [askOf(1, "soft"), askOf(2, "proven")];

  const closestOf = (
    bullets: readonly BuiltResumeBullet[],
    lineIds: readonly number[] = [],
  ) => gapsOf(builtOf({ asks, bullets }, lineIds))[0]?.note;

  test("is a line on the page that comes close, before the missed row", () => {
    const bullets = [rowOf(8, "missed", 1), rowOf(5, "page", 1)];

    expect(closestOf(bullets, [5])).toBe("Closest: Line 5.");
  });

  test("is of two such lines the one whose own ask it is", () => {
    // A line's first row is of its own ask.
    const bullets = [
      rowOf(5, "page", 2),
      rowOf(5, "page", 1),
      rowOf(6, "page", 1),
    ];

    expect(closestOf(bullets, [5, 6])).toBe("Closest: Line 6.");
  });

  test("is otherwise the one that stands first on the page", () => {
    const bullets = [rowOf(6, "page", 1), rowOf(5, "page", 1)];

    expect(closestOf(bullets, [5, 6])).toBe("Closest: Line 5.");
  });

  test("is else the missed row, with the words its brackets settle to", () => {
    const tweaks: Tweak[] = [
      {
        kind: "bracket_dropped",
        before: "[with sagas]",
        after: "",
        cause: "not_asked",
      },
      {
        kind: "choice_picked",
        before: "[React | Vue]",
        after: "Vue",
        cause: "framework_lead",
      },
    ];
    const missed = rowOf(8, "missed", 1, {
      wording: "Kept the state [with sagas] in [React | Vue].",
      tweaks: JSON.stringify(tweaks),
    });

    expect(closestOf([missed])).toBe("Closest: Kept the state in Vue.");
  });

  test("is a missed row in full only when it was left off for space", () => {
    const cut = rowOf(8, "missed", 1, { match: "full" });

    expect(closestOf([cut])).toBe("Left off for space: Wording 8.");
    expect(closestOf([{ ...cut, match: "touches" }])).toBe(
      "Closest: Wording 8.",
    );
    // A line on the page that comes close is named before it.
    expect(closestOf([cut, rowOf(5, "page", 1)], [5])).toBe("Closest: Line 5.");
  });

  test("is left out for an ask with neither", () => {
    expect(closestOf([rowOf(5, "page", 2)], [5])).toBeUndefined();
  });
});

test("words a bullet left off as the page would, in the posting's spelling", () => {
  const tweaks: Tweak[] = [
    { kind: "swap", before: "React", after: "ReactJS", cause: "asked" },
  ];
  const built = builtOf({
    content: {
      jobs: [],
      projects: [],
      // One longer name is a tag of the bullet, the other only a spelling a
      // swap held at the build.
      swappedSpellings: ["React", "ReactJS", "React Test", "RT"],
    },
    asks: [askOf(1, "soft")],
    bullets: [
      rowOf(2, "missed", 1, {
        wording: "Tuned React, React Native and React Test lists.",
        tweaks: JSON.stringify(tweaks),
      }),
    ],
  });
  const tags = new Map([["bullet-2", ["React", "React Native"]]]);

  const [gap] = graded(resumeGapsOf(built, NOW, "UTC", tags)).groups.flatMap(
    (group) => group.gaps,
  );

  expect(gap.note).toBe(
    "Closest: Tuned ReactJS, React Native and React Test lists.",
  );
});
