import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findOwnerPhone, saveOwnerPhone } from "../owner-contact-queries.ts";

const FIRST = new Date("2026-12-01T09:00:00.000Z");
const LATER = new Date("2026-12-02T09:00:00.000Z");
const PHONE = "(555) 010-0142";
const OTHER_PHONE = "+1 555.010.0142";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function rows() {
  return database
    .prepare("SELECT id, phone, saved_at FROM owner_contact")
    .all()
    .map((row) => ({ ...row }));
}

describe("the owner's phone number", () => {
  test("is undefined until one is saved", () => {
    expect(findOwnerPhone(database)).toBeUndefined();
  });

  test("is kept in one row, which a new number replaces", () => {
    saveOwnerPhone(database, PHONE, FIRST);
    saveOwnerPhone(database, OTHER_PHONE, LATER);

    expect(findOwnerPhone(database)).toBe(OTHER_PHONE);
    expect(rows()).toEqual([
      { id: 1, phone: OTHER_PHONE, saved_at: LATER.toISOString() },
    ]);
  });

  test("is left as it was by a save of the same number", () => {
    saveOwnerPhone(database, PHONE, FIRST);
    saveOwnerPhone(database, PHONE, LATER);

    expect(rows()).toEqual([
      { id: 1, phone: PHONE, saved_at: FIRST.toISOString() },
    ]);
  });

  test("loses its row when it is removed", () => {
    saveOwnerPhone(database, PHONE, FIRST);
    saveOwnerPhone(database, undefined, LATER);

    expect(findOwnerPhone(database)).toBeUndefined();
    expect(rows()).toEqual([]);
  });

  test("cannot have a second row", () => {
    saveOwnerPhone(database, PHONE, FIRST);

    expect(() =>
      database
        .prepare(
          "INSERT INTO owner_contact (id, phone, saved_at) VALUES (2, ?, ?)",
        )
        .run(OTHER_PHONE, LATER.toISOString()),
    ).toThrow(/CHECK constraint/);
  });
});
