import { describe, expect, test } from "vitest";
import { tileBoxesOf } from "../../skill-tiles/tile-rows";
import { rankedSkillsOf } from "../growth-ranking";
import {
  closestWordsOf,
  countLineWordsOf,
  growthStateOf,
  jobRowsOf,
  labelCountsOf,
  NO_RESUMES_TEXT,
  NOTHING_MISSING_TEXT,
  type SkillGroup,
  type SkillTile,
} from "../growth-text";
import { leftOff, onPage, unprovenOf } from "./unproven-asks";

type Asks = Parameters<typeof rankedSkillsOf>[0];

function stateOf(asks: Asks, jobCount = 40) {
  return growthStateOf({ skills: rankedSkillsOf(asks, [], []), jobCount });
}

function groupsOf(asks: Asks, jobCount?: number): SkillGroup[] {
  const state = stateOf(asks, jobCount);
  return state.kind === "tiles" ? [...state.groups] : [];
}

const tilesOf = (asks: Asks, jobCount?: number): SkillTile[] =>
  groupsOf(asks, jobCount).flatMap(({ large, small }) => [...large, ...small]);

const namesOf = (tiles: readonly SkillTile[]) =>
  tiles.map(({ skill }) => skill.name);

const skillOf = (...asks: Asks) => rankedSkillsOf(asks, [], [])[0];

// One job for each label given.
const kafkaAsksOf = (labels: readonly Asks[number]["label"][]) =>
  labels.map((label, place) => unprovenOf("Kafka", place + 1, { label }));

const THREE_LABELS: Asks = [
  unprovenOf("Kafka", 1, { label: "preferred" }),
  unprovenOf("Kafka", 2, { label: "critical" }),
  unprovenOf("Kafka", 3, { label: "critical" }),
  unprovenOf("Kafka", 4, { label: "required" }),
];

describe("the tiles", () => {
  test("holds technologies to learn on your own, and duties and people skills on the job", () => {
    const groups = groupsOf([
      unprovenOf("mentoring", 1, { kind: "people" }),
      unprovenOf("Kafka", 1),
      unprovenOf("api design and integration", 1, { kind: "duty" }),
    ]);

    expect(groups.map(({ title, small }) => [title, namesOf(small)])).toEqual([
      ["Learn on your own", ["Kafka"]],
      ["Learn on the job", ["API design and integration", "Mentoring"]],
    ]);
  });

  test.each([
    ["technology", "Learn on your own"],
    ["people", "Learn on the job"],
  ] as const)("leaves out a group with no skill: %s alone", (kind, title) => {
    const groups = groupsOf([unprovenOf("Kafka", 1, { kind })]);

    expect(groups.map((group) => group.title)).toEqual([title]);
  });

  test("are large for two jobs or more and small for one, each in the list's order", () => {
    const asks = (name: string, ...labels: readonly Asks[number]["label"][]) =>
      labels.map((label, place) => unprovenOf(name, place + 1, { label }));
    const [group] = groupsOf([
      ...asks("Ansible", "preferred", "preferred"),
      ...asks("Bun", "critical"),
      ...asks("Kafka", "preferred"),
      ...asks("Zig", "critical", "required", "preferred"),
    ]);

    expect(namesOf(group.large)).toEqual(["Zig", "Ansible"]);
    expect(namesOf(group.small)).toEqual(["Bun", "Kafka"]);
    expect(group.large.every(({ boxes }) => boxes !== undefined)).toBe(true);
    expect(group.small.every(({ boxes }) => boxes === undefined)).toBe(true);
  });

  test("size a large tile by its jobs out of the number counted, not out of those listed", () => {
    const asks = kafkaAsksOf(["required", "required", "required"]);
    const [tile] = tilesOf(asks, 4);

    expect([tile.boxes]).toEqual(tileBoxesOf([3 / 4]));
    expect([tile.boxes]).not.toEqual(tileBoxesOf([1]));
  });

  test("have a key of their own for a technology and a skill of one name", () => {
    const tiles = tilesOf([
      unprovenOf("accessibility", 1),
      unprovenOf("accessibility", 2, { kind: "duty" }),
    ]);

    expect(new Set(tiles.map(({ key }) => key)).size).toBe(2);
  });

  test("has a dot for each job, those of one label together, Critical first", () => {
    const [tile] = tilesOf(THREE_LABELS);

    expect(
      tile.dots.map(({ strength, isNewLabel }) => [strength, isNewLabel]),
    ).toEqual([
      ["strong", false],
      ["strong", false],
      ["middle", true],
      ["pale", true],
    ]);
  });

  test("says the name and then the dots in words, leaving out a label with none", () => {
    expect(tilesOf(THREE_LABELS)[0].spokenName).toBe(
      "Kafka, 2 Critical, 1 Required, 1 Preferred",
    );
    expect(tilesOf([unprovenOf("Go", 1)])[0].spokenName).toBe("Go, 1 Required");
  });

  test("has a tile's name to clear", () => {
    expect(tilesOf([unprovenOf("Node.js", 1)])[0].skill.clearedName).toBe(
      "node",
    );
  });

  test("shows 10 jobs as 10 dots, with no counts", () => {
    const [tile] = tilesOf(kafkaAsksOf(Array(10).fill("required")));

    expect(tile.dots).toHaveLength(10);
    expect(tile.counts).toBeUndefined();
  });

  test.each([
    {
      labels: ["preferred", "critical", "required"] as const,
      counts: [
        ["Critical", "strong", 4],
        ["Required", "middle", 3],
        ["Preferred", "pale", 4],
      ],
    },
    {
      labels: ["preferred", "critical"] as const,
      counts: [
        ["Critical", "strong", 5],
        ["Preferred", "pale", 6],
      ],
    },
  ])(
    "counts 11 jobs by label, of $labels, and says them in words",
    ({ labels, counts }) => {
      const asked = Array.from(
        { length: 11 },
        (_, place) => labels[place % labels.length],
      );
      const [tile] = tilesOf(kafkaAsksOf(asked));

      expect(
        tile.counts?.map(({ word, strength, count }) => [
          word,
          strength,
          count,
        ]),
      ).toEqual(counts);
      expect(tile.spokenName).toBe(
        [
          "Kafka",
          ...counts.map(([word, , count]) => `${String(count)} ${word}`),
        ].join(", "),
      );
    },
  );

  test.each(["CI/CD", "C++", "C#", "R&D tooling", "Ruby on Rails", "50% ?=x"])(
    "gives %s a tile of its own, with its own jobs",
    (name) => {
      const tiles = tilesOf([unprovenOf("Kafka", 1), unprovenOf(name, 2)]);
      const tile = tiles.find(({ skill }) => skill.name === name);

      expect(new Set(tiles.map(({ key }) => key)).size).toBe(2);
      expect(tile?.skill.jobs.map(({ postingId }) => postingId)).toEqual([2]);
    },
  );

  test("says nothing is missing when every ask is proven", () => {
    expect(stateOf([])).toEqual({
      kind: "message",
      text: NOTHING_MISSING_TEXT,
    });
  });

  test("says no resume is built with none", () => {
    expect(stateOf([], 0)).toEqual({ kind: "message", text: NO_RESUMES_TEXT });
    expect(NO_RESUMES_TEXT).toBe("No resumes built yet.");
    expect(NOTHING_MISSING_TEXT).toBe("Nothing is missing on your resumes.");
  });
});

describe("the first line", () => {
  test.each([
    [1, "saved job. Each dot is a job that asks for it."],
    [2, "saved jobs. Each dot is a job that asks for it."],
    [40, "saved jobs. Each dot is a job that asks for it."],
  ])("has these words after the number %i", (jobCount, words) => {
    expect(countLineWordsOf(jobCount)).toBe(words);
  });
});

describe("an open tile", () => {
  test("counts its jobs by label, leaving out a label with none", () => {
    expect(
      labelCountsOf(skillOf(...THREE_LABELS)).map(
        ({ count, word }) => `${String(count)} ${word}`,
      ),
    ).toEqual(["2 Critical", "1 Required", "1 Preferred"]);
    expect(labelCountsOf(skillOf(unprovenOf("Go", 1)))).toHaveLength(1);
  });

  test("has a row for each job with the posting's first line behind the ask that counts", () => {
    const description = [
      "- We run Kafka in production.",
      "- Kafka is how our services talk.",
      "- Some Kafka Streams would help.",
    ].join("\n");
    const rows = jobRowsOf(
      skillOf(
        unprovenOf("Kafka", 1, {
          label: "preferred",
          quotes: '["Kafka Streams"]',
          description,
        }),
        unprovenOf("Kafka", 1, {
          label: "critical",
          quotes: '["services talk","run Kafka"]',
          description,
        }),
      ),
    );

    expect(rows).toEqual([
      {
        postingId: 1,
        title: "Title 1",
        company: "Company 1",
        strength: "strong",
        labelWord: "Critical",
        line: "We run Kafka in production.",
      },
    ]);
  });

  test("shows a quote the posting no longer holds, and no line with no quote", () => {
    const lineOf = (quotes: string) =>
      jobRowsOf(skillOf(unprovenOf("Kafka", 1, { quotes })))[0].line;

    expect(lineOf('["Kafka at scale"]')).toBe("Kafka at scale");
    expect(lineOf("[]")).toBeUndefined();
  });

  test("has the words of the line on the page", () => {
    const skill = skillOf(
      unprovenOf("Kafka", 1, { closest: onPage("Ran the queue.") }),
    );

    expect(closestWordsOf(skill, new Map())).toBe("Ran the queue.");
  });

  test("words a bullet left off with its tweaks, its tags and the swaps of the build", () => {
    const skill = skillOf(
      unprovenOf("Kafka", 1, {
        content: {
          jobs: [],
          projects: [],
          swappedSpellings: ["Postgres", "PostgreSQL"],
        },
        closest: leftOff("soft", {
          bullet_key: "queue",
          wording: "Moved Postgres jobs to a queue [in Go].",
          tweaks: JSON.stringify([
            { kind: "bracket_dropped", before: "[in Go]", after: "" },
            { kind: "swap", before: "Postgres", after: "PostgreSQL" },
          ]),
        }),
      }),
    );

    expect(
      closestWordsOf(skill, new Map([["queue", ["Postgres", "Go"]]])),
    ).toBe("Moved PostgreSQL jobs to a queue.");
  });

  test("has no closest bullet when no bullet comes near", () => {
    expect(
      closestWordsOf(skillOf(unprovenOf("Kafka", 1)), new Map()),
    ).toBeUndefined();
  });
});
