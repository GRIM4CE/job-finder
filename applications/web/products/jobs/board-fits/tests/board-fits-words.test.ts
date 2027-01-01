import type { BoardFitRow } from "@job-finder/database/board-fit-queries";
import { describe, expect, test } from "vitest";
import type { GivenListing } from "../../replace-posting/replace-forms";
import { boardFitsContentOf, unverifiedGrayLine } from "../board-fits-words";

const NOW = new Date("2026-12-14T15:00:00.000Z");
const TWO_DAYS_AGO = "2026-12-12T15:00:00.000Z";
const SCORES = "Other jobs here scored 88 and 64.";

function linkOf(id: number): string {
  return `https://job-boards.greenhouse.io/northwindlabs/jobs/${String(id)}`;
}

function fit(id: number, fields: Partial<BoardFitRow> = {}): BoardFitRow {
  return {
    id,
    posting_id: 1,
    url: linkOf(id),
    title: "Web Engineer",
    company: "northwindlabs",
    location: "Remote, United States",
    first_seen_at: TWO_DAYS_AGO,
    created_at: NOW.toISOString(),
    ...fields,
  };
}

const TWO = [fit(1), fit(2)];

function listing(read_status: GivenListing["read_status"], url: string) {
  return { read_status, url, last_error: null, description: null };
}

function contentOf(fits: readonly BoardFitRow[], given?: GivenListing) {
  return boardFitsContentOf(fits, given, NOW, "UTC");
}

describe("boardFitsContentOf", () => {
  test.each([
    [2, "Two jobs fit on the company's board"],
    [3, "Three jobs fit on the company's board"],
    [4, "Four jobs fit on the company's board"],
    [5, "Five jobs fit on the company's board"],
  ])("heads %s rows with their count", (count, heading) => {
    const fits = Array.from({ length: count }, (_, index) => fit(index + 1));

    expect(contentOf(fits)?.heading).toBe(heading);
  });

  test("shows nothing with no kept row", () => {
    expect(contentOf([])).toBeUndefined();
  });

  test.each([
    ["a place and a time", {}, "Remote, United States, posted 2 days ago"],
    ["a time alone", { location: null }, "Posted 2 days ago"],
    ["a place alone", { first_seen_at: null }, "Remote, United States"],
    ["neither", { location: null, first_seen_at: null }, undefined],
  ])("gives a row's line with %s", (_what, fields, line) => {
    expect(contentOf([fit(1, fields), fit(2)])?.rows[0]?.line).toBe(line);
  });

  test("links a title to a web address alone", () => {
    const fits = [fit(1), fit(2, { url: "javascript:alert(1)" })];

    expect(contentOf(fits)?.rows.map((row) => row.href)).toEqual([
      linkOf(1),
      undefined,
    ]);
  });

  function stateOf(given?: GivenListing) {
    const content = contentOf(TWO, given);
    return {
      isReading: content?.isReading,
      busy: content?.rows.map((row) => row.isBusy),
      failedLine: content?.failedLine,
    };
  }

  const AT_REST = {
    isReading: false,
    busy: [false, false],
    failedLine: undefined,
  };

  test("is at rest with no link of the owner's", () => {
    expect(stateOf()).toEqual(AT_REST);
  });

  test("locks every button and makes the row being read busy", () => {
    expect(stateOf(listing("waiting", linkOf(2)))).toEqual({
      ...AT_REST,
      isReading: true,
      busy: [false, true],
    });
  });

  test("locks every button for a link that is no row's, with none busy", () => {
    expect(stateOf(listing("waiting", linkOf(9)))).toEqual({
      ...AT_REST,
      isReading: true,
    });
  });

  test("says that a row's job could not be read", () => {
    expect(stateOf(listing("missing", linkOf(1)))).toEqual({
      ...AT_REST,
      failedLine: "That job could not be read.",
    });
  });

  test("says nothing of a failed link that is no row's", () => {
    expect(stateOf(listing("missing", linkOf(9)))).toEqual(AT_REST);
  });
});

describe("unverifiedGrayLine", () => {
  test.each([
    [
      "the jobs that fit and then the scores",
      2,
      SCORES,
      `Two jobs fit on the company's board. ${SCORES}`,
    ],
    ["the jobs that fit alone", 5, "", "Five jobs fit on the company's board."],
    ["the scores alone", 0, SCORES, SCORES],
    ["nothing", 0, "", ""],
  ])("reads %s", (_what, fitCount, scoresLine, line) => {
    expect(unverifiedGrayLine(fitCount, scoresLine)).toBe(line);
  });
});
