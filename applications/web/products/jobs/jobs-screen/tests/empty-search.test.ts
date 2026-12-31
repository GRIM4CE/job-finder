import type { ViewCounts } from "@job-finder/database/saved-job-queries";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { isFirstRunSearch, NoNewJobs } from "../empty-search";

const AGENCIES_LINE = "Jobs from agencies are hidden.";
const CONTRACTS_LINE = "Contract jobs are hidden.";

const NOTHING: ViewCounts = {
  new: 0,
  unverified: 0,
  low: 0,
  saved: 0,
  reviewing: 0,
  applied: 0,
  interviewing: 0,
  offer: 0,
  closed: 0,
};

function switchesOf(isHidingAgencies: boolean, isHidingContracts: boolean) {
  return { isHidingAgencies, isHidingContracts };
}

// The text of each paragraph under "No new jobs", in order.
function linesUnder(isHidingAgencies: boolean, isHidingContracts: boolean) {
  const markup = renderToStaticMarkup(
    createElement(NoNewJobs, {
      mailSentence: undefined,
      switches: switchesOf(isHidingAgencies, isHidingContracts),
    }),
  );
  return [...markup.matchAll(/<p[^>]*>([^<]*)<\/p>/g)].map(([, line]) => line);
}

describe("the lines of an empty Search", () => {
  test.each([
    ["neither switch", false, false, []],
    ["Hide contracts alone", false, true, [CONTRACTS_LINE]],
    ["Hide agencies alone", true, false, [AGENCIES_LINE]],
    ["both switches", true, true, [AGENCIES_LINE, CONTRACTS_LINE]],
  ])("with %s on", (_name, isAgencies, isContracts, lines) => {
    expect(linesUnder(isAgencies, isContracts)).toEqual(lines);
  });
});

describe("the first-run message", () => {
  test.each([
    [false, false, true],
    [false, true, false],
    [true, false, false],
    [true, true, false],
  ])(
    "with Hide agencies %s and Hide contracts %s shows: %s",
    (isAgencies, isContracts, isShown) => {
      expect(
        isFirstRunSearch(
          "new",
          NOTHING,
          switchesOf(isAgencies, isContracts),
          () => false,
        ),
      ).toBe(isShown);
    },
  );

  test.each([
    ["on another list", "low", NOTHING, false],
    ["with a job anywhere", "new", { ...NOTHING, saved: 1 }, false],
    ["with a mail account", "new", NOTHING, true],
  ] as const)("does not show %s", (_name, view, counts, hasMailAccount) => {
    expect(
      isFirstRunSearch(
        view,
        counts,
        switchesOf(false, false),
        () => hasMailAccount,
      ),
    ).toBe(false);
  });
});
