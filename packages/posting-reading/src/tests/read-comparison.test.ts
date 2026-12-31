import type {
  AskLabel,
  Knockout,
} from "@job-finder/database/deep-read-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import { describe, expect, test } from "vitest";
import { type ComparedRead, compareReads } from "../read-comparison.ts";

const DESCRIPTION = [
  "What you will do",
  "- Build the screens our customers use every day.",
  "- Write release notes for each change.",
  "- Mentor the newer engineers.",
  "What you need",
  "- Five years of web experience.",
  "- A computer science degree is required.",
  "- A current license from the issuing body is required.",
  "- A legal status to work here is required.",
].join("\n");

const YEARS: Knockout = {
  kind: "years",
  asked: "5 years",
  minimumYears: 5,
  quote: "Five years of web experience",
};
const DEGREE: Knockout = {
  kind: "degree",
  asked: "CS degree",
  minimumYears: null,
  quote: "A computer science degree is required",
};
const LICENSE: Knockout = {
  kind: "other",
  asked: "current license",
  minimumYears: null,
  quote: "A current license from the issuing body",
};
const STATUS: Knockout = {
  kind: "other",
  asked: "legal status",
  minimumYears: null,
  quote: "A legal status to work here",
};
const NO_DIFFERENCE = {
  mustHaveCount: 0,
  missedMustHaves: 0,
  missedKnockouts: 0,
};

function askOn(quote: string, label: AskLabel = "required") {
  return { label, quotes: [quote] };
}

function readOf(
  asks: ComparedRead["asks"] = [],
  knockouts: ComparedRead["knockouts"] = [],
): ComparedRead {
  return { asks, knockouts };
}

function compare(
  saveRead: ComparedRead,
  earlierRead: ComparedRead = readOf(),
  earlierCheck: KnockoutCheck | undefined = undefined,
) {
  return compareReads({
    description: DESCRIPTION,
    saveRead,
    earlierRead,
    earlierCheck,
  });
}

describe("compareReads, the must-haves", () => {
  test("do not count as missed an ask the earlier read quotes on the same line under another name", () => {
    expect(
      compare(
        readOf([askOn("Build the screens")]),
        readOf([askOn("customers use every day", "mentioned")]),
      ),
    ).toEqual({ ...NO_DIFFERENCE, mustHaveCount: 1 });
  });

  test("count as missed an ask on a line the earlier read did not quote", () => {
    expect(
      compare(
        readOf([askOn("Mentor the newer engineers", "critical")]),
        readOf([askOn("Build the screens")]),
      ),
    ).toEqual({ ...NO_DIFFERENCE, mustHaveCount: 1, missedMustHaves: 1 });
  });

  test.each(["preferred", "mentioned"] as const)(
    "do not count a %s ask on such a line",
    (label) => {
      expect(
        compare(
          readOf([askOn("Mentor the newer engineers", label)]),
          readOf([askOn("Build the screens")]),
        ),
      ).toEqual(NO_DIFFERENCE);
    },
  );

  test("take every quote of an ask, and every line that holds a quote", () => {
    const earlier = readOf([askOn("Write release notes")]);

    expect(
      compare(
        readOf([
          {
            label: "required",
            quotes: ["Mentor the newer", "release notes for each"],
          },
        ]),
        earlier,
      ),
    ).toEqual({ ...NO_DIFFERENCE, mustHaveCount: 1 });
    expect(compare(readOf([askOn("is required")]), earlier)).toMatchObject({
      missedMustHaves: 1,
    });
    expect(
      compare(readOf([askOn("is required")]), readOf([askOn("legal status")])),
    ).toMatchObject({ missedMustHaves: 0 });
  });
});

describe("compareReads, the knockouts", () => {
  test.each([
    ["years", YEARS],
    ["degree", DEGREE],
    ["other", LICENSE],
  ] as const)("count as missed a new %s one", (_kind, knockout) => {
    expect(compare(readOf([], [knockout]))).toEqual({
      ...NO_DIFFERENCE,
      missedKnockouts: 1,
    });
  });

  test.each([
    ["years", YEARS],
    ["degree", DEGREE],
  ] as const)(
    "do not count as missed a %s one that the earlier read held on another line",
    (_kind, knockout) => {
      const elsewhere = { ...knockout, quote: "Mentor the newer engineers" };

      expect(compare(readOf([], [knockout]), readOf([], [elsewhere]))).toEqual(
        NO_DIFFERENCE,
      );
    },
  );

  test.each([
    ["years", YEARS],
    ["degree", DEGREE],
    ["other", LICENSE],
  ] as const)(
    "do not count as missed a %s one that only the earlier check found",
    (kind, knockout) => {
      expect(
        compare(readOf([], [knockout]), readOf(), {
          kinds: [kind],
          settled: [],
        }),
      ).toEqual(NO_DIFFERENCE);
    },
  );

  test("hold an other one by its line, not by its kind", () => {
    expect(compare(readOf([], [LICENSE]), readOf([], [STATUS]))).toEqual({
      ...NO_DIFFERENCE,
      missedKnockouts: 1,
    });
    expect(
      compare(
        readOf([], [LICENSE]),
        readOf([], [{ ...STATUS, quote: "from the issuing body" }]),
      ),
    ).toEqual(NO_DIFFERENCE);
  });

  test("do not hold an other one by a knockout of another kind on its line", () => {
    const onItsLine = { ...YEARS, quote: "from the issuing body" };

    expect(
      compare(readOf([], [LICENSE]), readOf([], [onItsLine])),
    ).toMatchObject({ missedKnockouts: 1 });
  });
});
