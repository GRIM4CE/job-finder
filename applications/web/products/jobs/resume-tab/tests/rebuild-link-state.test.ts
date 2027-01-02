import { describe, expect, test } from "vitest";
import {
  isRebuilding,
  memoryAfter,
  type NewestBuild,
  NOTHING_SEEN,
  readOutWordsOf,
  rebuildLinkStateOf,
  type RebuildMemory,
  type RebuildPress,
  sheetNotesOf,
} from "../rebuild-link-state";
import type { ResumeNotes } from "../resume-notes";

const NOTES: ResumeNotes = {
  resumeId: 1,
  lines: {},
  summary: { pieces: [], line: undefined, gapLines: [] },
  skillsLine: undefined,
};

const build = (id: number, state: NewestBuild["state"]): NewestBuild => ({
  id,
  state,
});

const press = (change: Partial<RebuildPress> = {}): RebuildPress => ({
  rowIdBefore: 1,
  isBudgetIgnored: false,
  hasFailed: false,
  ...change,
});

type Shown = readonly [NewestBuild, RebuildPress?];

function memoryOf(shown: readonly Shown[]): RebuildMemory {
  return shown.reduce<RebuildMemory>(
    (kept, [newest, lastPress]) => memoryAfter(kept, newest, lastPress),
    NOTHING_SEEN,
  );
}

const newestOf = (shown: readonly Shown[]) =>
  shown.at(-1)?.[0] ?? build(1, "built");

// The link after the page has shown each of these in turn, the first being
// what it was loaded with.
function linkAfter(...shown: readonly Shown[]) {
  return rebuildLinkStateOf(newestOf(shown), memoryOf(shown));
}

const AT_REST = {
  words: "Rebuild",
  isFailed: false,
  isOff: false,
  isBudgetIgnored: false,
};
const REBUILDING = { ...AT_REST, words: "Rebuilding", isOff: true };
const FAILED = { ...AT_REST, words: "Failed, try again", isFailed: true };
const OVER_BUDGET = {
  ...AT_REST,
  words: "Rebuild over budget",
  isBudgetIgnored: true,
};

const RAN: Shown = [build(2, "building")];

describe("each row of the table", () => {
  test.each([
    ["a built newest row", [[build(1, "built")]], AT_REST, false],
    ["a building one", [RAN], REBUILDING, true],
    [
      "one that failed while the page was open",
      [RAN, [build(2, "failed")]],
      FAILED,
      false,
    ],
    [
      "one skipped for the budget while the page was open",
      [RAN, [build(2, "over_budget")]],
      OVER_BUDGET,
      false,
    ],
    [
      "one that failed before the page was loaded",
      [[build(2, "failed")]],
      AT_REST,
      false,
    ],
    [
      "one skipped before the page was loaded",
      [[build(2, "over_budget")]],
      AT_REST,
      false,
    ],
  ] as const)("for %s", (_case, shown, link, isHidden) => {
    expect(linkAfter(...shown)).toEqual(link);
    // The badge and the notes link, then the notes on and off.
    const isUnderWay = isRebuilding(newestOf(shown));
    expect(isUnderWay).toBe(isHidden);
    expect(sheetNotesOf(NOTES, isUnderWay)).toBe(isHidden ? undefined : NOTES);
    expect(sheetNotesOf("off", isUnderWay)).toBeUndefined();
    expect(sheetNotesOf(undefined, isUnderWay)).toBeUndefined();
  });

  test("hides nothing for a job with no build", () => {
    expect(isRebuilding(undefined)).toBe(false);
  });
});

describe("a build the page was open for", () => {
  test("is one that a press here added, even if it was never seen building", () => {
    expect(
      linkAfter([build(1, "built")], [build(2, "failed"), press()]),
    ).toEqual(FAILED);
  });

  test("is not one that came after it and was never seen", () => {
    expect(linkAfter(RAN, [build(3, "failed")])).toEqual(AT_REST);
  });

  test("shows nothing once it is built, and the next one counts anew", () => {
    const failed: Shown = [build(2, "failed")];
    const built: Shown = [build(3, "built")];

    expect(linkAfter(RAN, failed, [build(3, "building")], built)).toEqual(
      AT_REST,
    );
    // And a page loaded after it remembers none of it.
    expect(linkAfter(built)).toEqual(AT_REST);
  });

  test("keeps the same memory while there is nothing new", () => {
    const memory = memoryAfter(NOTHING_SEEN, build(2, "building"), undefined);

    expect(memoryAfter(memory, build(2, "building"), undefined)).toBe(memory);
    expect(memoryAfter(memory, build(2, "failed"), undefined)).toBe(memory);
  });
});

describe("the budget of Failed, try again", () => {
  const skipped: readonly Shown[] = [RAN, [build(2, "over_budget")]];
  const overBudget = press({ rowIdBefore: 2, isBudgetIgnored: true });
  const ignored: Shown = [build(3, "building"), overBudget];

  test("is ignored after this page's press of Rebuild over budget", () => {
    expect(
      linkAfter(...skipped, ignored, [build(3, "failed"), overBudget]),
    ).toEqual({ ...FAILED, isBudgetIgnored: true });
  });

  test("is kept after this page's press of Rebuild", () => {
    expect(
      linkAfter([build(1, "built")], [build(2, "failed"), press()]),
    ).toEqual(FAILED);
  });

  test("is kept for a build the page was loaded during", () => {
    expect(linkAfter(RAN, [build(2, "failed")])).toEqual(FAILED);
  });

  test("is kept for a build started elsewhere after one past the budget", () => {
    expect(
      linkAfter(
        ...skipped,
        ignored,
        [build(3, "built"), overBudget],
        [build(4, "building"), overBudget],
        [build(4, "failed"), overBudget],
      ),
    ).toEqual(FAILED);
  });

  test("is kept when a press past the budget added nothing", () => {
    const nothing = press({ rowIdBefore: 2, isBudgetIgnored: true });

    expect(
      linkAfter(
        ...skipped,
        [build(2, "over_budget"), nothing],
        [build(3, "building"), nothing],
        [build(3, "failed"), nothing],
      ),
    ).toEqual(FAILED);
  });
});

describe("a press that goes wrong", () => {
  const wrong = press({ hasFailed: true });

  test("gives Failed, try again until the page is loaded again", () => {
    const built: Shown = [build(1, "built")];

    expect(linkAfter(built, [build(1, "built"), wrong])).toEqual(FAILED);
    expect(linkAfter(built)).toEqual(AT_REST);
  });

  test("keeps the budget ignored when it was Rebuild over budget", () => {
    const lost = press({
      rowIdBefore: 2,
      isBudgetIgnored: true,
      hasFailed: true,
    });

    expect(
      linkAfter(
        RAN,
        [build(2, "over_budget")],
        [build(2, "over_budget"), lost],
      ),
    ).toEqual({ ...FAILED, isBudgetIgnored: true });
  });

  test("gives way to a newer build", () => {
    const built: Shown = [build(1, "built"), wrong];

    expect(linkAfter(built, [build(2, "building"), wrong])).toEqual(REBUILDING);
    expect(
      linkAfter(
        built,
        [build(2, "building"), wrong],
        [build(2, "built"), wrong],
      ),
    ).toEqual(AT_REST);
  });

  test("is over after a press that reaches the server and adds nothing", () => {
    expect(
      linkAfter([build(1, "built"), wrong], [build(1, "built"), press()]),
    ).toEqual(AT_REST);
  });
});

describe("what is read out", () => {
  const readOutAfter = (isOutOfDate: boolean, ...shown: readonly Shown[]) =>
    readOutWordsOf(newestOf(shown), memoryOf(shown), isOutOfDate);
  const ended: readonly Shown[] = [RAN, [build(2, "built")]];

  test("is Rebuilt once a build the page watched leaves a current resume", () => {
    expect(readOutAfter(false, ...ended)).toBe("Rebuilt");
    expect(
      readOutAfter(false, [build(1, "built")], [build(2, "built"), press()]),
    ).toBe("Rebuilt");
  });

  test("is else the link's words", () => {
    expect(readOutAfter(true, ...ended)).toBe("Rebuild");
    expect(readOutAfter(false, [build(2, "built")])).toBe("Rebuild");
    expect(readOutAfter(true, RAN)).toBe("Rebuilding");
    expect(readOutAfter(true, RAN, [build(2, "failed")])).toBe(
      "Failed, try again",
    );
  });
});
