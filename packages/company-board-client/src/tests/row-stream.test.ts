import { describe, expect, test } from "vitest";
import { cutRows } from "../row-stream.ts";

const ROWS = [
  {
    company: "maplelearning",
    title: 'Engineer, "Design" {Systems} [UI]',
    location: "Montréal \u{1F341}, Québec",
    tags: [{ name: "a}b]" }],
  },
  { company: "larkspurlabs", title: "back\\slash\\", location: null },
  {},
];
const TEXT = JSON.stringify(ROWS, undefined, 2);
const BYTES = Buffer.from(TEXT);

async function* piecesOf(pieces: readonly Uint8Array[]) {
  for (const piece of pieces) {
    yield await Promise.resolve(piece);
  }
}

async function rowsOf(pieces: readonly Uint8Array[]): Promise<unknown[]> {
  const rows: unknown[] = [];
  for await (const row of cutRows(piecesOf(pieces))) {
    rows.push(row);
  }
  return rows;
}

function cutAt(...ends: readonly number[]): Uint8Array[] {
  return [0, ...ends].map((start, index) => BYTES.subarray(start, ends[index]));
}

// The byte just past the first place the text holds this.
function byteAfter(part: string, extra = 0): number {
  const index = TEXT.indexOf(part);
  expect(index).toBeGreaterThan(-1);
  return Buffer.byteLength(TEXT.slice(0, index)) + extra;
}

describe("the rows cut from a stream", () => {
  test.each([
    ["inside a string", [byteAfter("maplelearning", 5)]],
    [
      "between a backslash and the quote it escapes",
      [byteAfter('\\"Design', 1)],
    ],
    ["between two backslashes of a pair", [byteAfter("\\\\slash", 1)]],
    ["inside a letter of two bytes", [byteAfter("é", 1)]],
    ["inside a letter of four bytes", [byteAfter("\u{1F341}", 2)]],
    ["between two rows, after the brace", [byteAfter("},\n  {", 1)]],
    ["between two rows, after the comma", [byteAfter("},\n  {", 2)]],
  ])("are whole when a piece ends %s", async (_where, ends) => {
    await expect(rowsOf(cutAt(...ends))).resolves.toEqual(ROWS);
  });

  test("are whole when every piece is one byte", async () => {
    const pieces = [...BYTES].map((byte) => Uint8Array.of(byte));

    await expect(rowsOf(pieces)).resolves.toEqual(ROWS);
  });

  test("are whole when an empty piece follows a backslash", async () => {
    const end = byteAfter('\\"Design', 1);

    await expect(rowsOf(cutAt(end, end))).resolves.toEqual(ROWS);
  });

  test("are none for an empty list", async () => {
    await expect(rowsOf([Buffer.from(" [ ] \n")])).resolves.toEqual([]);
  });

  test.each([
    ["is empty", ""],
    ["is not a list", '{"rows":[]}'],
    ["ends inside a row", '[{"title":"a'],
    ["ends before the list does", '[{"title":"a"},'],
    ["has no comma between two rows", "[{}{}]"],
    ["ends on a comma", "[{},]"],
    ["holds something that is no object", "[1]"],
    ["goes on past the list", "[{}]x"],
    ["has a row that is not JSON", "[{title}]"],
  ])("are refused for a file that %s", async (_what, text) => {
    await expect(rowsOf([Buffer.from(text)])).rejects.toThrow();
  });
});
