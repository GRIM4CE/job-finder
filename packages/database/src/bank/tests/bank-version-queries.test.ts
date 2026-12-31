import { describe, expect, it } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  addBankVersionIfNewer,
  getNewestBankVersion,
} from "../bank-version-queries.ts";

function add(
  database: Database,
  fileVersion: string,
  body: string,
  day = "01",
) {
  return addBankVersionIfNewer(database, {
    fileVersion,
    fileModifiedAt: "2026-11-02",
    pulledAt: `2026-12-${day}T09:00:00.000Z`,
    body,
  });
}

function rows(database: Database): unknown[] {
  return database.prepare("SELECT * FROM bank_version ORDER BY id").all();
}

function rowOf(id: number, fileVersion: string, body: string, day: string) {
  return {
    id,
    file_version: fileVersion,
    file_modified_at: "2026-11-02",
    pulled_at: `2026-12-${day}T09:00:00.000Z`,
    body,
  };
}

describe("addBankVersionIfNewer", () => {
  it("adds the first copy and a newer version, and neither the same nor an older one", () => {
    const database = openTestDatabase();
    const first = rowOf(1, "1.0.0", "A", "01");
    const second = rowOf(2, "1.1.0", "B", "02");
    expect(getNewestBankVersion(database)).toBeUndefined();

    expect(add(database, "1.0.0", "A", "01")).toEqual({
      outcome: "added",
      newest: first,
      previous: undefined,
    });
    expect(getNewestBankVersion(database)).toEqual(first);
    expect(rows(database)).toEqual([first]);

    expect(add(database, "1.1.0", "B", "02")).toEqual({
      outcome: "added",
      newest: second,
      previous: first,
    });
    expect(getNewestBankVersion(database)).toEqual(second);
    expect(rows(database)).toEqual([first, second]);

    expect(add(database, "1.1.0", "C", "03")).toEqual({
      outcome: "same",
      newest: second,
    });
    expect(getNewestBankVersion(database)).toEqual(second);
    expect(rows(database)).toEqual([first, second]);

    expect(add(database, "1.0.0", "D", "04")).toEqual({
      outcome: "older",
      newest: second,
    });
    expect(getNewestBankVersion(database)).toEqual(second);
    expect(rows(database)).toEqual([first, second]);
  });

  it("compares number by number, so 1.10.0 is newer than 1.9.0", () => {
    const database = openTestDatabase();
    add(database, "1.9.0", "A");

    expect(add(database, "1.10.0", "B").outcome).toBe("added");
    expect(rows(database)).toHaveLength(2);
    expect(add(database, "1.9.0", "C").outcome).toBe("older");
    expect(rows(database)).toHaveLength(2);
  });

  it("takes versions that differ only in leading zeros as the same", () => {
    const database = openTestDatabase();
    add(database, "1.1.0", "A");

    expect(add(database, "1.01.0", "B").outcome).toBe("same");
    expect(rows(database)).toHaveLength(1);
  });

  it("compares with the newest row by id, whatever its time", () => {
    const database = openTestDatabase();
    add(database, "1.0.0", "A", "03");
    add(database, "1.1.0", "B", "01");

    expect(add(database, "1.1.0", "C", "02")).toEqual({
      outcome: "same",
      newest: rowOf(2, "1.1.0", "B", "01"),
    });
    expect(rows(database)).toEqual([
      rowOf(1, "1.0.0", "A", "03"),
      rowOf(2, "1.1.0", "B", "01"),
    ]);
    expect(getNewestBankVersion(database)?.pulled_at).toBe(
      "2026-12-01T09:00:00.000Z",
    );
  });
});
