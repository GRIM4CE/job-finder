import { describe, expect, test } from "vitest";
import { sheetMissesOf } from "../sheet-misses.ts";

type Finding = Parameters<typeof sheetMissesOf>[0][number];

function finding(id: number, facts: Partial<Finding>): Finding {
  return {
    id,
    kind: "awkward_wording",
    about: "bullet",
    bank_bullet_id: 7,
    note: `Note ${String(id)}.`,
    ...facts,
  };
}

type Note = Parameters<typeof sheetMissesOf>[1][number];

function noteOn(
  id: number,
  about: Note["about"],
  bankBulletId: number | null = null,
  createdAt = "2026-12-26T12:00:00.000Z",
): Note {
  return {
    id,
    about,
    bank_bullet_id: bankBulletId,
    note: `Mine ${String(id)}.`,
    created_at: createdAt,
  };
}

const noteMiss = (id: number, day = "Dec 26") => ({
  key: `owner-${String(id)}`,
  label: "Your note",
  detail: day,
  words: `Mine ${String(id)}.`,
  noteId: id,
});

const miss = (id: number, detail = "Awkward wording") => ({
  key: `review-${String(id)}`,
  label: "Review",
  detail,
  words: `Note ${String(id)}.`,
});

describe("sheetMissesOf", () => {
  test("puts a comment under its bullet or the summary, and one about a keyword nowhere", () => {
    const misses = sheetMissesOf(
      [
        finding(1, {}),
        finding(2, {
          about: "summary",
          bank_bullet_id: null,
          kind: "weak_fit",
        }),
        finding(3, {
          about: "keyword",
          bank_bullet_id: null,
          kind: "missing_keyword",
        }),
        finding(4, { bank_bullet_id: 9, kind: "repetition" }),
      ],
      [],
      "UTC",
    );

    expect(misses).toEqual({
      lines: { 7: [miss(1)], 9: [miss(4, "Repetition")] },
      summary: [miss(2, "Weak fit")],
    });
  });

  test("keeps the card's order for two comments about one line", () => {
    const summary = { about: "summary", bank_bullet_id: null } as const;

    const misses = sheetMissesOf(
      [
        finding(5, {}),
        finding(3, summary),
        finding(2, {}),
        finding(1, summary),
      ],
      [],
      "UTC",
    );

    expect(misses).toEqual({
      lines: { 7: [miss(5), miss(2)] },
      summary: [miss(3), miss(1)],
    });
  });

  test("puts the owner's notes after the comments, the oldest first, each with its day", () => {
    const misses = sheetMissesOf(
      [finding(1, {}), finding(2, { about: "summary", bank_bullet_id: null })],
      [
        noteOn(3, "bullet", 7, "2026-12-24T12:00:00.000Z"),
        noteOn(4, "summary"),
        noteOn(5, "bullet", 9),
        noteOn(6, "bullet", 7),
      ],
      "UTC",
    );

    expect(misses).toEqual({
      lines: {
        7: [miss(1), noteMiss(3, "Dec 24"), noteMiss(6)],
        9: [noteMiss(5)],
      },
      summary: [miss(2), noteMiss(4)],
    });
  });

  test("leaves out the notes on the whole resume", () => {
    expect(sheetMissesOf([], [noteOn(1, "resume")], "UTC")).toEqual({
      lines: {},
      summary: [],
    });
  });

  test("reads a note's day in the zone it is given", () => {
    const written = noteOn(1, "summary", null, "2026-12-27T03:00:00.000Z");
    // Three and a half hours behind UTC, so still the 26th there.

    expect(sheetMissesOf([], [written], "-03:30").summary).toEqual([
      noteMiss(1),
    ]);
  });
});
