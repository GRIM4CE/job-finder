import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { AskCoverage } from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { topOf } from "../resume-top.ts";
import { type TopGapPiece, topGapsOf } from "../top-gaps.ts";
import { askOf, bulletOf, readOf } from "./small-bank.ts";
import {
  fitOf,
  type Given,
  onPageOf,
  proofOf,
  topInputOf,
} from "./top-inputs.ts";

const BULLETS = ["a", "b", "c", "d"].map((id) => bulletOf(id, "Built it."));
const TESTING = askOf(1, "testing", "required", "duty");
const MENTORING = askOf(2, "mentoring", "required", "people");
const REACT = askOf(3, "React", "required");
const STYLE = askOf(4, "writing", "required", "people");

// The gaps of a pick with the top chosen from it. An ask is proven by a fact of
// the bank or by the page only when it is named here.
function gapsOf(
  asks: readonly AskRow[],
  given: Partial<Given> = {},
  proven: readonly number[] = [],
) {
  const input = topInputOf({
    pieces: [],
    bullets: BULLETS,
    read: readOf(asks),
    ...given,
  });
  const coverages = asks.map(({ id }) => {
    const coverage: AskCoverage = proven.includes(id) ? "proven" : "none";
    return { askId: id, coverage };
  });
  return topGapsOf({ ...input, asks: coverages, top: topOf(input) });
}

const ofKind = (kind: TopGapPiece["kind"], gaps: readonly TopGapPiece[]) =>
  gaps.filter((gap) => gap.kind === kind);

const rowBelow = (bulletKey: string, askId: number) =>
  onPageOf(bulletKey, askId, { placement: "missed" });

describe("a duty or people ask with no fit phrase", () => {
  const missing = (...parts: Parameters<typeof gapsOf>) =>
    ofKind("no_fit_phrase", gapsOf(...parts));

  test("is missing when a bullet on the page fully proves it", () => {
    const rows = [onPageOf("a", 1), onPageOf("b", 2)];

    expect(missing([TESTING, MENTORING], { rows })).toEqual([
      { kind: "no_fit_phrase", askId: 1, bulletKey: null },
      { kind: "no_fit_phrase", askId: 2, bulletKey: null },
    ]);
  });

  test.each([
    ["a technology", REACT, [onPageOf("a", 3)]],
    ["an ask a bullet off the page alone proves", TESTING, [rowBelow("a", 1)]],
    [
      "an ask the page only comes close to",
      TESTING,
      [onPageOf("a", 1, { match: "soft" })],
    ],
  ])("is not %s", (_case, ask, rows) => {
    expect(missing([ask], { rows })).toEqual([]);
  });

  test("is not one whose phrase was not used, whatever the case of its name", () => {
    const asks = [
      TESTING,
      MENTORING,
      STYLE,
      askOf(5, "UX", "required", "duty"),
    ];
    const rows = asks.map(({ id }) => onPageOf("a", id));
    const pieces = ["Testing", "mentoring", "writing", "ux"].map((name) =>
      fitOf(`fit-${name}`, [name]),
    );

    expect(missing(asks, { rows, pieces })).toEqual([]);
  });

  test("is not one whose phrase is about AI", () => {
    const pieces = [fitOf("fit-ai-tools", ["testing"])];

    expect(missing([TESTING], { rows: [onPageOf("a", 1)], pieces })).toEqual(
      [],
    );
  });
});

describe("a proven must-have with no usable result line", () => {
  const missing = (...parts: Parameters<typeof gapsOf>) =>
    ofKind("no_result_line", gapsOf(...parts));
  const piece = (bulletKey: string, askId = 1) => ({
    kind: "no_result_line",
    askId,
    bulletKey,
  });

  test.each([
    ["the first on the page, in its order", ["c", "b"], ["d"], "c"],
    ["one on the page before one off it", ["d"], ["a"], "d"],
    ["the first in the file when none is on the page", [], ["c", "b"], "b"],
  ])("names %s", (_case, onPage, below, named) => {
    const rows = [
      ...onPage.map((key) => onPageOf(key, 1)),
      ...below.map((key) => rowBelow(key, 1)),
    ];

    expect(missing([TESTING], { rows })).toEqual([piece(named)]);
  });

  test.each([
    ["on the page", onPageOf("a", 1)],
    ["off the page", rowBelow("a", 1)],
  ])("is not there with a line on the bullet %s", (_case, row) => {
    const pieces = [proofOf("proof-a", ["a"])];

    expect(missing([TESTING], { rows: [row], pieces })).toEqual([]);
  });

  test("is not there for a line passed over for its bullet or for coming third", () => {
    const asks = [TESTING, MENTORING, STYLE];
    const rows = [
      onPageOf("a", 1),
      onPageOf("b", 2),
      onPageOf("c", 2),
      onPageOf("d", 4),
    ];
    const pieces = [
      proofOf("first", ["a"]),
      proofOf("shares", ["a", "d"]),
      proofOf("second", ["b"]),
      proofOf("third", ["c"]),
    ];
    const input = topInputOf({ pieces, rows, read: readOf(asks) });

    expect(topOf(input).results?.map(({ id }) => id)).toEqual([
      "first",
      "second",
    ]);
    expect(missing(asks, { rows, pieces })).toEqual([]);
  });

  test.each([
    ["the rule for requires", proofOf("needy", ["a"], { requires: ["Vue"] })],
    ["the rule for AI", proofOf("proof-ai-search", ["a"])],
    ["naming a bullet the file lacks", proofOf("gone", ["a", "gone"])],
  ])("is there beside a line that fails %s", (_case, entry) => {
    const rows = [onPageOf("a", 1)];

    expect(missing([TESTING], { rows, pieces: [entry] })).toEqual([piece("a")]);
  });
});

describe("a must-have no bullet proves", () => {
  const missing = (...parts: Parameters<typeof gapsOf>) =>
    ofKind("no_bullet", gapsOf(...parts));

  test("is missing, also when a bullet comes close", () => {
    const rows = [onPageOf("a", 1, { match: "soft" })];

    expect(missing([TESTING, REACT], { rows })).toEqual([
      { kind: "no_bullet", askId: 1, bulletKey: null },
      { kind: "no_bullet", askId: 3, bulletKey: null },
    ]);
  });

  test("is not one a fact of the bank proves", () => {
    const years = askOf(1, "professional experience", "required", "duty");

    expect(missing([years], {}, [1])).toEqual([]);
  });

  test("is not one a bullet off the page proves", () => {
    expect(missing([TESTING], { rows: [rowBelow("a", 1)] })).toEqual([]);
  });
});

describe("the count of result lines", () => {
  const lines = [proofOf("one", ["a"]), proofOf("two", ["b"])];
  const few = { kind: "few_result_lines", askId: null, bulletKey: null };

  test.each([
    [0, [few]],
    [1, [few]],
    [2, []],
  ])("with %d of them", (count, expected) => {
    expect(gapsOf([], { pieces: lines.slice(0, count) })).toEqual(expected);
  });
});

test("a preferred ask gives nothing", () => {
  const preferred = askOf(1, "testing", "preferred", "duty");
  const pieces = [proofOf("one", ["b"]), proofOf("two", ["c"])];

  expect(gapsOf([preferred], { pieces, rows: [onPageOf("a", 1)] })).toEqual([]);
  expect(gapsOf([preferred], { pieces })).toEqual([]);
});

test("the heaviest ask comes first, its kinds in order, and the count last", () => {
  const critical = askOf(5, "security", "critical", "duty");
  const rows = [onPageOf("a", 5), onPageOf("b", 1)];

  expect(
    gapsOf([TESTING, critical], { rows }).map(({ kind, askId }) => [
      kind,
      askId,
    ]),
  ).toEqual([
    ["no_fit_phrase", 5],
    ["no_result_line", 5],
    ["no_fit_phrase", 1],
    ["no_result_line", 1],
    ["few_result_lines", null],
  ]);
});
