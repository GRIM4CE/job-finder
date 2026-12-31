import { describe, expect, test } from "vitest";
import type { AskLabel } from "@job-finder/database/deep-read-queries";
import type { ClearedSkillRow } from "@job-finder/database/growth-queries";
import { rankedSkillsOf } from "../growth-ranking";
import { leftOff, onPage, unprovenOf } from "./unproven-asks";

const namesOf = (skills: ReturnType<typeof rankedSkillsOf>) =>
  skills.map(({ name }) => name);

// One ask of each label, each in a job of its own.
const jobsOf = (name: string, ...labels: readonly AskLabel[]) =>
  labels.map((label, place) => unprovenOf(name, place + 1, { label }));

describe("the order of the skills", () => {
  test("puts one Critical job before two Preferred ones", () => {
    const skills = rankedSkillsOf(
      [
        ...jobsOf("Ansible", "preferred", "preferred"),
        ...jobsOf("Zig", "critical"),
      ],
      [],
      [],
    );

    expect(namesOf(skills)).toEqual(["Zig", "Ansible"]);
  });

  test("weighs a Required job 2", () => {
    const skills = rankedSkillsOf(
      [
        ...jobsOf("Ansible", "preferred"),
        ...jobsOf("Bun", "critical"),
        ...jobsOf("Zig", "required"),
      ],
      [],
      [],
    );

    expect(namesOf(skills)).toEqual(["Bun", "Zig", "Ansible"]);
  });

  test("puts more jobs first at the same weight", () => {
    const skills = rankedSkillsOf(
      [
        ...jobsOf("Ansible", "critical"),
        ...jobsOf("Zig", "preferred", "preferred", "preferred"),
        ...jobsOf("Bun", "required", "preferred"),
      ],
      [],
      [],
    );

    expect(namesOf(skills)).toEqual(["Zig", "Bun", "Ansible"]);
  });

  test("goes by name at the same weight and jobs", () => {
    const skills = rankedSkillsOf(
      [...jobsOf("Zig"), ...jobsOf("Bun", "required")].concat(
        jobsOf("Zig", "required"),
        jobsOf("ansible", "required"),
      ),
      [],
      [],
    );

    expect(namesOf(skills)).toEqual(["ansible", "Bun", "Zig"]);
  });
});

describe("what is one skill", () => {
  test('takes "Node" and "Node.js" as one, named as the newest resume has it', () => {
    const skills = rankedSkillsOf(
      [unprovenOf("Node.js", 2), unprovenOf("Node", 1)],
      [],
      [],
    );

    expect(skills).toMatchObject([{ name: "Node.js" }]);
    expect(skills[0].jobs.map(({ resumeId }) => resumeId)).toEqual([2, 1]);
  });

  test("takes swapped spellings as one, also through two swaps", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Postgres", 1),
        unprovenOf("PostgreSQL", 2),
        unprovenOf("PSQL", 3),
      ],
      [
        { term: "Postgres", equalTerm: "PostgreSQL" },
        { term: "PSQL", equalTerm: "PostgreSQL" },
      ],
      [],
    );

    expect(skills).toMatchObject([{ name: "PSQL" }]);
    expect(skills[0].jobs).toHaveLength(3);
  });

  test("keeps technologies with no swap apart", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("C", 1),
        unprovenOf("C++", 1),
        unprovenOf("C#", 1),
        unprovenOf("Postgres", 1),
        unprovenOf("PostgreSQL", 1),
      ],
      [],
      [],
    );

    expect(skills).toHaveLength(5);
  });

  test("takes a duty and a people skill of one name as one", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("mentoring", 1, { kind: "duty" }),
        unprovenOf("mentoring", 2, { kind: "people" }),
      ],
      [],
      [],
    );

    expect(skills).toMatchObject([{ kind: "skill", name: "Mentoring" }]);
    expect(skills[0].jobs).toHaveLength(2);
  });

  test("keeps duties of different names apart, whatever the swaps say", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("mentoring", 1, { kind: "duty" }),
        unprovenOf("coaching", 1, { kind: "duty" }),
      ],
      [{ term: "mentoring", equalTerm: "coaching" }],
      [],
    );

    expect(skills).toHaveLength(2);
  });

  test("keeps a technology and a duty of one name apart, each under its own name", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("accessibility", 1),
        unprovenOf("accessibility", 2, { kind: "duty" }),
      ],
      [],
      [],
    );

    expect(skills).toHaveLength(2);
    expect(skills.find(({ kind }) => kind === "technology")).toMatchObject({
      name: "accessibility",
    });
    expect(skills.find(({ kind }) => kind === "skill")).toMatchObject({
      name: "Accessibility",
    });
  });

  test("keeps a technology and a duty apart when they are written otherwise", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Mentoring", 1),
        unprovenOf("mentoring", 1, { kind: "duty" }),
      ],
      [],
      [],
    );

    expect(skills.map(({ kind }) => kind).toSorted()).toEqual([
      "skill",
      "technology",
    ]);
  });
});

describe("a job with several asks for one skill", () => {
  test("counts once, with the heaviest label", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Node", 1, { label: "preferred", position: 0 }),
        unprovenOf("Node.js", 1, { label: "critical", position: 1 }),
      ],
      [],
      [],
    );

    expect(skills).toMatchObject([{ name: "Node.js" }]);
    expect(skills[0].jobs).toMatchObject([{ label: "critical" }]);
  });

  test("counts the first in the read at a tie", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Node", 1, { position: 4 }),
        unprovenOf("Node.js", 1, { position: 2 }),
      ],
      [],
      [],
    );

    expect(skills[0].jobs.map(({ position }) => position)).toEqual([2]);
    expect(skills[0].name).toBe("Node.js");
  });

  test("lists the jobs by label, then the newest resume first", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Kafka", 1, { label: "preferred" }),
        unprovenOf("Kafka", 2, { label: "critical" }),
        unprovenOf("Kafka", 3, { label: "preferred" }),
        unprovenOf("Kafka", 4, { label: "required" }),
        unprovenOf("Kafka", 5, { label: "critical" }),
      ],
      [],
      [],
    );

    expect(skills[0].jobs.map(({ resumeId }) => resumeId)).toEqual([
      5, 2, 4, 3, 1,
    ]);
  });
});

describe("the closest bullet", () => {
  const closestOf = (...asks: Parameters<typeof rankedSkillsOf>[0]) =>
    rankedSkillsOf(asks, [], [])[0].closest?.closest;

  test("is a soft line on a page, before a newer one left off", () => {
    expect(
      closestOf(
        unprovenOf("Go", 3, { closest: leftOff("soft") }),
        unprovenOf("Go", 1, { closest: onPage("On the page.") }),
        unprovenOf("Go", 2, { closest: leftOff("touches") }),
      ),
    ).toEqual(onPage("On the page."));
  });

  test("is then a missed row that is soft, before a newer one that touches", () => {
    expect(
      closestOf(
        unprovenOf("Go", 1, { closest: leftOff("soft") }),
        unprovenOf("Go", 2, { closest: leftOff("touches") }),
      ),
    ).toEqual(leftOff("soft"));
  });

  test("is else one that only touches", () => {
    expect(
      closestOf(
        unprovenOf("Go", 2),
        unprovenOf("Go", 1, { closest: leftOff("touches") }),
      ),
    ).toEqual(leftOff("touches"));
  });

  test("is the newest resume's at a tie", () => {
    expect(
      closestOf(
        unprovenOf("Go", 1, { closest: onPage("Older.") }),
        unprovenOf("Go", 2, { closest: onPage("Newer.") }),
      ),
    ).toEqual(onPage("Newer."));
  });

  test("is found over every ask of a job, the counted one or not", () => {
    expect(
      closestOf(
        unprovenOf("Node", 1, {
          label: "critical",
          closest: leftOff("touches"),
        }),
        unprovenOf("Node.js", 1, {
          label: "preferred",
          closest: onPage("On the page."),
        }),
      ),
    ).toEqual(onPage("On the page."));
  });

  test("is the heavier ask's when one resume has two as near", () => {
    expect(
      closestOf(
        unprovenOf("Node", 1, {
          label: "preferred",
          closest: onPage("Lighter."),
        }),
        unprovenOf("Node.js", 1, {
          label: "critical",
          closest: onPage("Heavier."),
        }),
      ),
    ).toEqual(onPage("Heavier."));
  });

  test("is none when there is none", () => {
    const skills = rankedSkillsOf([unprovenOf("Go", 1)], [], []);

    expect(skills[0].closest).toBeUndefined();
  });
});

const BEFORE_CLEAR = "2026-12-10T11:59:59.999Z";
const CLEARED_AT = "2026-12-10T12:00:00.000Z";
const AFTER_CLEAR = "2026-12-10T12:00:00.001Z";

const clearedOf = (
  kind: ClearedSkillRow["kind"],
  name: string,
): ClearedSkillRow => ({ id: 1, kind, name, cleared_at: CLEARED_AT });

describe("a cleared skill", () => {
  test("is left out when no resume of its jobs was built after the clear, the same instant included", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Kafka", 1, { builtAt: BEFORE_CLEAR }),
        unprovenOf("Kafka", 2, { builtAt: CLEARED_AT }),
        unprovenOf("Vue", 3, { builtAt: BEFORE_CLEAR }),
      ],
      [],
      [clearedOf("technology", "kafka")],
    );

    expect(namesOf(skills)).toEqual(["Vue"]);
  });

  test("comes back with the jobs and the closest bullet of later resumes alone", () => {
    const skills = rankedSkillsOf(
      [
        unprovenOf("Kafka", 1, {
          label: "critical",
          builtAt: BEFORE_CLEAR,
          closest: onPage("Built before."),
        }),
        unprovenOf("Kafka", 2, {
          builtAt: AFTER_CLEAR,
          closest: leftOff("touches"),
        }),
        unprovenOf("Kafka", 3, { builtAt: CLEARED_AT }),
      ],
      [],
      [clearedOf("technology", "kafka")],
    );

    expect(namesOf(skills)).toEqual(["Kafka"]);
    expect(skills[0].jobs.map(({ resumeId }) => resumeId)).toEqual([2]);
    expect(skills[0].closest?.closest).toEqual(leftOff("touches"));
  });

  test("is left out under another spelling that a term swap joins to it", () => {
    const asks = [unprovenOf("PostgreSQL", 1, { builtAt: BEFORE_CLEAR })];
    const swaps = [{ term: "Postgres", equalTerm: "PostgreSQL" }];
    const [{ clearedName }] = rankedSkillsOf(
      [unprovenOf("Postgres", 2)],
      swaps,
      [],
    );
    const cleared = [clearedOf("technology", clearedName)];

    expect(rankedSkillsOf(asks, swaps, cleared)).toEqual([]);
    expect(rankedSkillsOf(asks, [], cleared)).toHaveLength(1);
  });

  test.each([
    ["technology", "skill"],
    ["skill", "technology"],
  ] as const)(
    "of kind %s does not hide the %s of the same name",
    (clearedKind, keptKind) => {
      const skills = rankedSkillsOf(
        [
          unprovenOf("accessibility", 1, { builtAt: BEFORE_CLEAR }),
          unprovenOf("accessibility", 2, {
            kind: "duty",
            builtAt: BEFORE_CLEAR,
          }),
        ],
        [],
        [clearedOf(clearedKind, "accessibility")],
      );

      expect(skills.map(({ kind }) => kind)).toEqual([keptKind]);
    },
  );
});

describe("the name a skill is cleared under", () => {
  test.each([
    ["technology", "Node.js", "node"],
    ["duty", "api design and integration", "api design and integration"],
    ["people", "mentoring", "mentoring"],
  ] as const)("of a %s ask named %s is %s", (kind, name, clearedName) => {
    const skills = rankedSkillsOf([unprovenOf(name, 1, { kind })], [], []);

    expect(skills[0].clearedName).toBe(clearedName);
  });

  test("is one name for every spelling a term swap joins", () => {
    const swaps = [{ term: "Postgres", equalTerm: "PostgreSQL" }];
    const namesUnder = ["Postgres", "PostgreSQL"].map(
      (name) => rankedSkillsOf([unprovenOf(name, 1)], swaps, [])[0].clearedName,
    );

    expect(namesUnder).toEqual(["postgres", "postgres"]);
  });
});
