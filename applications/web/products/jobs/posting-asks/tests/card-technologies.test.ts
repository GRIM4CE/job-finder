import type { AskLabel } from "@job-finder/database/deep-read-queries";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { cardTechnologiesOf } from "../card-technologies.ts";

function asked(name: string, label: AskLabel) {
  return { name, label };
}

const KNOWN = ["React", "TypeScript"];
const NO_PAIRS = technologyRulesOf([]);

function pairRow(
  technology: string,
  counts_for: string,
  strength: "proof" | "close",
) {
  return {
    id: 1,
    technology,
    counts_for,
    strength,
    is_both_ways: 0,
    created_at: "2026-12-23T12:00:00.000Z",
  } as const;
}

describe("cardTechnologiesOf", () => {
  test("orders by label and then by the read", () => {
    const technologies = [
      asked("Preferred One", "preferred"),
      asked("Required One", "required"),
      asked("Critical One", "critical"),
      asked("Preferred Two", "preferred"),
      asked("Required Two", "required"),
      asked("Critical Two", "critical"),
    ];

    expect(
      cardTechnologiesOf(technologies, undefined, NO_PAIRS).map(
        ({ name }) => name,
      ),
    ).toEqual([
      "Critical One",
      "Critical Two",
      "Required One",
      "Required Two",
      "Preferred One",
      "Preferred Two",
    ]);
  });

  test("marks a Critical or Required technology that the bank lacks, and no other", () => {
    const technologies = [
      asked("React", "critical"),
      asked("Kubernetes", "critical"),
      asked("TypeScript", "required"),
      asked("Terraform", "required"),
      asked("React.js", "preferred"),
    ];

    expect(cardTechnologiesOf(technologies, KNOWN, NO_PAIRS)).toEqual([
      { name: "React", isMissing: false },
      { name: "Kubernetes", isMissing: true },
      { name: "TypeScript", isMissing: false },
      { name: "Terraform", isMissing: true },
      { name: "React.js", isMissing: false },
    ]);
  });

  test("leaves off a Preferred technology that the bank lacks before it counts to 8", () => {
    const technologies = [
      asked("Lacked", "preferred"),
      ...Array.from({ length: 7 }, (_, index) =>
        asked(`Required ${String(index)}`, "required"),
      ),
      asked("React", "preferred"),
      asked("TypeScript", "preferred"),
    ];

    const names = cardTechnologiesOf(technologies, KNOWN, NO_PAIRS).map(
      ({ name }) => name,
    );

    expect(names).toHaveLength(8);
    expect(names).not.toContain("Lacked");
    expect(names.at(-1)).toBe("React");
  });

  test("stops at the first 8", () => {
    const technologies = Array.from({ length: 22 }, (_, index) =>
      asked(`Tool ${String(index)}`, "required"),
    );

    expect(
      cardTechnologiesOf(technologies, KNOWN, NO_PAIRS).map(({ name }) => name),
    ).toEqual(technologies.slice(0, 8).map(({ name }) => name));
  });

  test("leaves out Only mentioned", () => {
    const technologies = [
      asked("React", "mentioned"),
      asked("Docker", "mentioned"),
      asked("TypeScript", "required"),
    ];

    expect(cardTechnologiesOf(technologies, KNOWN, NO_PAIRS)).toEqual([
      { name: "TypeScript", isMissing: false },
    ]);
  });

  test("marks and leaves off none with no bank", () => {
    const technologies = [
      asked("Kubernetes", "critical"),
      asked("Terraform", "required"),
      asked("Nomad", "preferred"),
    ];

    expect(cardTechnologiesOf(technologies, undefined, NO_PAIRS)).toEqual([
      { name: "Kubernetes", isMissing: false },
      { name: "Terraform", isMissing: false },
      { name: "Nomad", isMissing: false },
    ]);
  });

  test("marks one that a pair only brings close, and none that a pair proves", () => {
    const rules = technologyRulesOf([
      pairRow("React", "HTML", "proof"),
      pairRow("React", "Vue", "close"),
    ]);
    const technologies = [
      asked("HTML", "critical"),
      asked("Vue", "required"),
      asked("Vue", "preferred"),
    ];

    expect(cardTechnologiesOf(technologies, KNOWN, rules)).toEqual([
      { name: "HTML", isMissing: false },
      { name: "Vue", isMissing: true },
    ]);
  });

  test("gives a normal tag to one the bank has under a swapped spelling", () => {
    const swap = {
      id: 1,
      term: "TypeScript",
      equal_term: "TS",
      created_at: "2026-12-24T12:00:00.000Z",
    };
    const technologies = [asked("TS", "critical"), asked("TS", "preferred")];

    expect(
      cardTechnologiesOf(technologies, KNOWN, technologyRulesOf([], [swap])),
    ).toEqual([
      { name: "TS", isMissing: false },
      { name: "TS", isMissing: false },
    ]);
  });

  test("gives an empty list for no technologies", () => {
    expect(cardTechnologiesOf([], KNOWN, NO_PAIRS)).toEqual([]);
    expect(cardTechnologiesOf([], undefined, NO_PAIRS)).toEqual([]);
  });
});
