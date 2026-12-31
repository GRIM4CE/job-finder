import { describe, expect, test } from "vitest";
import {
  ownerNoteWordsOf,
  readNoteSubject,
  readTypedNote,
} from "../owner-note-words.ts";

const noteAt = (id: number, createdAt = "2026-12-26T12:00:00.000Z") => ({
  id,
  note: `Note ${String(id)}.`,
  created_at: createdAt,
});

describe("ownerNoteWordsOf", () => {
  test.each([
    [0, undefined],
    [1, "1 note"],
    [3, "3 notes"],
  ])("counts %i notes", (count, countText) => {
    const notes = Array.from({ length: count }, (_, index) => noteAt(index));

    expect(ownerNoteWordsOf(notes, "UTC").countText).toBe(countText);
  });

  test("gives each note with the day it was written, in the order given", () => {
    expect(ownerNoteWordsOf([noteAt(1), noteAt(2)], "UTC").notes).toEqual([
      { id: 1, note: "Note 1.", dayText: "Dec 26" },
      { id: 2, note: "Note 2.", dayText: "Dec 26" },
    ]);
  });

  test("reads the day in the zone it is given", () => {
    const written = noteAt(1, "2026-12-27T03:00:00.000Z");
    // Three and a half hours behind UTC, so still the 26th there.
    const behind = "-03:30";

    expect(ownerNoteWordsOf([written], behind).notes[0].dayText).toBe("Dec 26");
    expect(ownerNoteWordsOf([written], "UTC").notes[0].dayText).toBe("Dec 27");
  });
});

describe("readTypedNote", () => {
  test("trims the note and keeps its line breaks as one character each", () => {
    expect(readTypedNote("  Too short.\r\nSay more. \r\n ")).toBe(
      "Too short.\nSay more.",
    );
  });

  test.each([
    ["an empty note", ""],
    ["a note of spaces and line breaks", "  \r\n  "],
    ["a note of 1,001 characters", "a".repeat(1001)],
    ["no field", null],
  ])("gives nothing for %s", (_name, typed) => {
    expect(readTypedNote(typed)).toBeUndefined();
  });

  test("keeps a note of exactly 1,000 characters whose line breaks arrive as two", () => {
    // Nine letters and a break, 100 times over, and no break to trim at the end.
    const typed = `${"abcdefghi\r\n".repeat(99)}abcdefghij`;

    expect(typed.length).toBeGreaterThan(1000);
    expect(readTypedNote(typed)).toHaveLength(1000);
  });
});

describe("readNoteSubject", () => {
  test.each([
    ["resume", null, { about: "resume", bankBulletId: null }],
    ["summary", null, { about: "summary", bankBulletId: null }],
    // Only a note on a bullet keeps the line it was sent with.
    ["summary", "7", { about: "summary", bankBulletId: null }],
    ["bullet", "7", { about: "bullet", bankBulletId: 7 }],
  ])("reads %s with the line %j", (about, line, subject) => {
    expect(readNoteSubject(about, line)).toEqual(subject);
  });

  test.each([
    ["a bullet with no line", "bullet", null],
    ["a bullet with a line that is no number", "bullet", "seven"],
    ["an unknown subject", "keyword", "7"],
    ["no subject", null, "7"],
  ])("gives nothing for %s", (_name, about, line) => {
    expect(readNoteSubject(about, line)).toBeUndefined();
  });
});
