import type { TechnologyPair } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { readPairFields, type Relation } from "../pair-fields.ts";

const EMPTY = "Enter both technologies, each up to 60 characters.";
const SAME = "Enter two different technologies.";
const HERE = "That pair is already here.";
const LONGEST = "n".repeat(60);
const FIRST = ["technology"];
const SECOND = ["countsFor"];
const BOTH = ["technology", "countsFor"];

function read(
  technology: string,
  countsFor: string,
  relation: Relation = "proof",
  pairs: readonly TechnologyPair[] = [],
) {
  const typed = { technology, countsFor, relation };
  return readPairFields(typed, { pairs, swaps: [] });
}

function pairOf(
  technology: string,
  countsFor: string,
  strength: TechnologyPair["strength"],
  isBothWays = false,
): TechnologyPair {
  return { technology, countsFor, strength, isBothWays };
}

describe("an add that is refused", () => {
  test.each([
    ["the first field is empty", "", "HTML", EMPTY, FIRST],
    ["the second field is empty", "React", "", EMPTY, SECOND],
    ["a field holds only spaces", "React", "   ", EMPTY, SECOND],
    ["both fields are empty", "", "", EMPTY, BOTH],
    ["the first name is over 60", `${LONGEST}n`, "HTML", EMPTY, FIRST],
    ["the second name is over 60", "React", `${LONGEST}n`, EMPTY, SECOND],
    ["both are one text", "React", "React", SAME, BOTH],
    ["both are one name", "Node", "Node.js", SAME, BOTH],
    ["both differ in letter case", "html", "HTML", SAME, BOTH],
  ])("when %s", (_name, technology, countsFor, refusal, faulty) => {
    expect(read(technology, countsFor)).toEqual({
      isRefused: true,
      refusal,
      faulty,
    });
  });

  const there = [
    pairOf("React", "HTML", "proof"),
    pairOf("Vue", "React", "close"),
    pairOf("Jest", "Vitest", "close", true),
  ];

  test.each([
    ["the same proof", "React", "HTML", "proof"],
    ["the same direction, close", "React", "HTML", "one-way"],
    ["a pair of both ways over a proof", "HTML", "React", "both-ways"],
    ["the same direction as a close pair", "Vue", "React", "proof"],
    ["React and Vue both ways", "React", "Vue", "both-ways"],
    ["one way of a pair of both", "Vitest", "Jest", "proof"],
    ["a pair of both over one of both", "Jest", "Vitest", "both-ways"],
    ["another spelling of the names", "ReactJS", "html", "proof"],
  ] as const)(
    "when a pair covers %s",
    (_name, technology, countsFor, relation) => {
      expect(read(technology, countsFor, relation, there)).toEqual({
        isRefused: true,
        refusal: HERE,
        faulty: BOTH,
      });
    },
  );
});

describe("an add that goes through", () => {
  test("keeps the names as typed, without the spaces at their ends", () => {
    expect(read("  React JS ", " html  ", "proof")).toEqual({
      isRefused: false,
      pair: pairOf("React JS", "html", "proof"),
    });
  });

  test.each([
    ["proof", "proof", false],
    ["one-way", "close", false],
    ["both-ways", "close", true],
  ] as const)("makes a %s row's pair", (relation, strength, isBothWays) => {
    expect(read("React", "Vue", relation)).toEqual({
      isRefused: false,
      pair: pairOf("React", "Vue", strength, isBothWays),
    });
  });

  test("takes names of 60 characters", () => {
    expect(read(LONGEST, "HTML")).toMatchObject({ isRefused: false });
  });

  test("takes HTML comes close to React beside React proves HTML", () => {
    const there = [pairOf("React", "HTML", "proof")];

    expect(read("HTML", "React", "one-way", there)).toMatchObject({
      isRefused: false,
    });
  });

  test("takes a pair that only shares a name with one that is there", () => {
    const there = [pairOf("React", "HTML", "proof")];

    expect(read("React", "CSS", "proof", there)).toMatchObject({
      isRefused: false,
    });
    expect(read("Vue", "HTML", "proof", there)).toMatchObject({
      isRefused: false,
    });
  });
});

describe("the two examples of directions", () => {
  test("React and Vue both ways is refused while Vue comes close to React is there", () => {
    const there = [pairOf("Vue", "React", "close")];

    expect(read("React", "Vue", "both-ways", there)).toEqual({
      isRefused: true,
      refusal: HERE,
      faulty: BOTH,
    });
  });

  test("React proves HTML and HTML comes close to React can both be there", () => {
    const there = [pairOf("HTML", "React", "close")];

    expect(read("React", "HTML", "proof", there)).toMatchObject({
      isRefused: false,
    });
  });
});

describe("the refusals beside a swap of K8s and Kubernetes", () => {
  const swaps = [{ term: "K8s", equalTerm: "Kubernetes" }];
  const readWith = (
    technology: string,
    countsFor: string,
    pairs: readonly TechnologyPair[] = [],
  ) =>
    readPairFields(
      { technology, countsFor, relation: "proof" },
      { pairs, swaps },
    );

  test("say K8s proves Kubernetes is two equal names", () => {
    expect(readWith("K8s", "Kubernetes")).toEqual({
      isRefused: true,
      refusal: SAME,
      faulty: BOTH,
    });
  });

  test("say Kubernetes proves Docker is there while K8s proves Docker is", () => {
    const there = [pairOf("K8s", "Docker", "proof")];

    expect(readWith("Kubernetes", "Docker", there)).toEqual({
      isRefused: true,
      refusal: HERE,
      faulty: BOTH,
    });
  });
});
