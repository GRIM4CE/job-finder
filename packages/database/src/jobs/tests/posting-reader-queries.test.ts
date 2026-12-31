import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findPostingReader,
  savePostingReader,
} from "../posting-reader-queries.ts";

const EARLIER = new Date("2026-12-01T09:00:00.000Z");
const LATER = new Date("2026-12-05T09:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("the posting reader", () => {
  test("is Haiku, never saved, with no row", () => {
    expect(findPostingReader(database)).toEqual({
      reader: "haiku",
      savedAt: undefined,
    });
  });

  test("stores nothing when Haiku is picked with no row", () => {
    savePostingReader(database, "haiku", EARLIER);

    expect(findPostingReader(database).savedAt).toBeUndefined();
  });

  test("keeps the other reader with when it was picked", () => {
    savePostingReader(database, "sonnet", EARLIER);

    expect(findPostingReader(database)).toEqual({
      reader: "sonnet",
      savedAt: EARLIER.toISOString(),
    });
  });

  test("keeps saved_at when the reader in use is saved again", () => {
    savePostingReader(database, "sonnet", EARLIER);
    savePostingReader(database, "sonnet", LATER);

    expect(findPostingReader(database).savedAt).toBe(EARLIER.toISOString());
  });

  test("takes a new saved_at when the reader changes back", () => {
    savePostingReader(database, "sonnet", EARLIER);
    savePostingReader(database, "haiku", LATER);

    expect(findPostingReader(database)).toEqual({
      reader: "haiku",
      savedAt: LATER.toISOString(),
    });
    expect(
      database.prepare("SELECT id FROM posting_reader").all(),
    ).toHaveLength(1);
  });
});
