import type { PostingAsk } from "@job-finder/database/posting-ask-queries";
import { describe, expect, test } from "vitest";
import { askedSkillsOf } from "../asked-skills.ts";
import type { TermSwap } from "../technology-match.ts";

function ask(
  postingId: number,
  name: string,
  kind: PostingAsk["kind"] = "technology",
): PostingAsk {
  return { postingId, name, kind, label: "required", quotes: "[]" };
}

const skillsOf = (
  asks: readonly PostingAsk[],
  swaps: readonly TermSwap[] = [],
) => askedSkillsOf(asks, swaps);

const namesOf = (asks: readonly PostingAsk[]) =>
  skillsOf(asks).map(({ name }) => name);

describe("askedSkillsOf", () => {
  test("joins a technology's spellings, under a key of its kind and joined name", () => {
    const asks = [ask(1, "Node.js"), ask(2, "NodeJS"), ask(3, "node")];

    expect(skillsOf(asks)).toEqual([
      {
        key: "technology:node",
        kind: "technology",
        name: "node",
        group: "technology",
        asks,
      },
    ]);
  });

  test("joins the technologies a term swap says are one", () => {
    const swaps = [{ term: "Kubernetes", equalTerm: "K8s" }];
    const skills = skillsOf([ask(1, "K8s"), ask(2, "Kubernetes")], swaps);

    expect(skills).toHaveLength(1);
    expect(skills[0].asks.map(({ postingId }) => postingId)).toEqual([1, 2]);
  });

  test("keeps a technology and a duty of one name apart", () => {
    const skills = skillsOf([ask(1, "testing"), ask(2, "testing", "duty")]);

    expect(skills.map(({ key, name, group }) => [key, name, group])).toEqual([
      ["technology:testing", "testing", "technology"],
      ["skill:testing", "Testing", "work"],
    ]);
  });

  test("shows the spelling most of the asks use", () => {
    const asks = [ask(1, "Node.js"), ask(2, "Node.js"), ask(9, "NodeJS")];

    expect(namesOf(asks)).toEqual(["Node.js"]);
  });

  test("shows, at a tie, the spelling of the posting with the highest id", () => {
    expect(namesOf([ask(1, "NodeJS"), ask(2, "Node.js")])).toEqual(["Node.js"]);
    expect(namesOf([ask(2, "NodeJS"), ask(1, "Node.js")])).toEqual(["NodeJS"]);
  });

  test("writes another name as the tags do", () => {
    const asks = [
      ask(1, "api design and integration", "duty"),
      ask(1, "mentoring", "people"),
    ];

    expect(namesOf(asks)).toEqual(["API design and integration", "Mentoring"]);
  });

  test.each([
    ["duty", "testing", "work"],
    ["people", "mentoring", "people"],
    ["technology", "React", "technology"],
  ] as const)("puts a %s ask in its group", (kind, name, group) => {
    expect(skillsOf([ask(1, name, kind)])).toMatchObject([{ group }]);
  });

  test("takes the group of the kind most of the asks have", () => {
    const asks = [
      ask(1, "communication", "duty"),
      ask(2, "communication", "people"),
      ask(3, "communication", "people"),
    ];

    expect(skillsOf(asks)).toMatchObject([{ group: "people" }]);
  });

  test("takes The work at a tie of a duty and a people skill", () => {
    const asks = [
      ask(1, "communication", "people"),
      ask(2, "communication", "duty"),
    ];

    expect(skillsOf(asks)).toMatchObject([{ group: "work" }]);
  });

  test.each([
    "professional experience",
    "domain experience",
    "degree or education",
    "portfolio or work samples",
    "computer science fundamentals",
    "startup experience",
  ])("puts %s in Background", (name) => {
    expect(skillsOf([ask(1, name, "duty")])).toMatchObject([
      { group: "background" },
    ]);
  });
});
