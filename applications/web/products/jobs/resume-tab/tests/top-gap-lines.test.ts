import type { ResumeTop } from "@job-finder/database/resume-queries";
import type { TopGapRow } from "@job-finder/database/top-gap-queries";
import { describe, expect, test } from "vitest";
import { topGapLinesOf } from "../top-gap-lines";

type AskRowFacts = Extract<TopGapRow, { ask_id: number }>;
type AskFacts = Partial<
  Pick<AskRowFacts, "name" | "ask_kind" | "label" | "position">
> & { readonly quote?: string };

const NO_BULLET = {
  bank_bullet_id: null,
  bullet_key: null,
  text: null,
} as const;

function askOf(askId: number, { quote, ...facts }: AskFacts = {}) {
  return {
    id: askId,
    resume_id: 1,
    ask_id: askId,
    name: `Tool ${String(askId)}`,
    ask_kind: "technology",
    label: "required",
    position: askId,
    quotes: JSON.stringify(quote === undefined ? [] : [quote, "Another."]),
    ...facts,
  } as const;
}

const noFit = (askId: number, facts?: AskFacts): TopGapRow => ({
  ...askOf(askId, facts),
  ...NO_BULLET,
  kind: "no_fit_phrase",
});

const noBullet = (askId: number, facts?: AskFacts): TopGapRow => ({
  ...askOf(askId, facts),
  ...NO_BULLET,
  kind: "no_bullet",
});

const noResult = (
  askId: number,
  bankBulletId: number,
  text: string,
): TopGapRow => ({
  ...askOf(askId, { name: "testing", ask_kind: "duty" }),
  kind: "no_result_line",
  bank_bullet_id: bankBulletId,
  bullet_key: `bullet-${String(bankBulletId)}`,
  text,
});

const FEW: TopGapRow = {
  ...NO_BULLET,
  id: 9,
  resume_id: 1,
  kind: "few_result_lines",
  ask_id: null,
  name: null,
  ask_kind: null,
  label: null,
  position: null,
  quotes: null,
};

const topWith = (count: number): ResumeTop => ({
  fits: [],
  results: Array.from({ length: count }, (_, at) => ({
    id: `proof-${String(at)}`,
    text: "A result.",
  })),
});

const linesOf = (...rows: TopGapRow[]) => topGapLinesOf(rows, undefined, []);

describe("a line on no fit phrase", () => {
  const accessibility = { name: "accessibility", ask_kind: "duty" } as const;

  test.each([
    [
      "the posting's first words",
      "Build interfaces that meet WCAG 2.2",
      "No fit phrase answers Accessibility, which the posting asks for as “Build interfaces that meet WCAG 2.2”.",
    ],
    [
      "words that end their own sentence",
      "Build accessible interfaces.",
      "No fit phrase answers Accessibility, which the posting asks for as “Build accessible interfaces.”",
    ],
    ["no words", undefined, "No fit phrase answers Accessibility."],
  ])("with %s", (_case, quote, line) => {
    expect(linesOf(noFit(1, { ...accessibility, quote }))).toEqual([line]);
  });
});

describe("a line on no result line", () => {
  const text = "Wrote the [Playwright] suite that gates every release.";
  const words = (bullet: string) =>
    `No result line stands on the bullet that proves Testing: “${bullet}”`;

  test("has a bullet on the page in the page's words", () => {
    const lines = [{ bankBulletId: 4, text: "Wrote the Playwright suite." }];

    expect(topGapLinesOf([noResult(1, 4, text)], undefined, lines)).toEqual([
      words("Wrote the Playwright suite."),
    ]);
  });

  test("has a bullet off the page with every bracket left out", () => {
    const lines = [{ bankBulletId: 5, text: "Another line." }];

    expect(topGapLinesOf([noResult(1, 4, text)], undefined, lines)).toEqual([
      words("Wrote the suite that gates every release."),
    ]);
  });
});

test("an ask no bullet proves says so, under its name as saved", () => {
  expect(linesOf(noBullet(1, { name: "iOS" }))).toEqual([
    "No bullet proves iOS yet, so no result line can show it.",
  ]);
});

test.each([
  [1, "Only one result line fits this posting."],
  [0, "No result line fits this posting."],
])("a top with %d result lines says so", (count, line) => {
  expect(topGapLinesOf([FEW], topWith(count), [])).toEqual([line]);
});

test("one ask's kinds come in order, and the count of result lines last", () => {
  expect(linesOf(FEW, noResult(1, 4, "Built it."), noFit(1))).toEqual([
    "No fit phrase answers Tool 1.",
    "No result line stands on the bullet that proves Testing: “Built it.”",
    "No result line fits this posting.",
  ]);
});

test("a line about a critical ask comes before one about a required ask", () => {
  const critical = { label: "critical", position: 9 } as const;

  expect(linesOf(noBullet(1), noBullet(2, critical))).toEqual([
    "No bullet proves Tool 2 yet, so no result line can show it.",
    "No bullet proves Tool 1 yet, so no result line can show it.",
  ]);
});

describe("how many lines are shown", () => {
  const rowsOf = (count: number) =>
    Array.from({ length: count }, (_, at) => noFit(at + 1));
  const line = (askId: number) =>
    `No fit phrase answers Tool ${String(askId)}.`;
  const firstThree = [line(1), line(2), line(3)];

  test.each([
    [0, []],
    [3, firstThree],
    [4, [...firstThree, "And 1 more."]],
    [5, [...firstThree, "And 2 more."]],
    [12, [...firstThree, "And 9 more."]],
  ])("with %d missing pieces", (count, expected) => {
    expect(linesOf(...rowsOf(count))).toEqual(expected);
  });
});
