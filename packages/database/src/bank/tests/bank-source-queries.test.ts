import { describe, expect, it } from "vitest";
import { openTestDatabase } from "../../test-database.ts";
import { getBankSource, saveBankSource } from "../bank-source-queries.ts";

describe("saveBankSource", () => {
  it("has nothing before the first save", () => {
    expect(getBankSource(openTestDatabase())).toBeUndefined();
  });

  it("leaves one row, the last one saved, when saved twice", () => {
    const database = openTestDatabase();

    saveBankSource(
      database,
      "https://first.example/resume.json",
      "2026-12-01T09:00:00.000Z",
    );
    saveBankSource(
      database,
      "https://second.example/resume.json",
      "2026-12-02T09:00:00.000Z",
    );

    expect(database.prepare("SELECT * FROM bank_source").all()).toHaveLength(1);
    expect(getBankSource(database)).toEqual({
      id: 1,
      address: "https://second.example/resume.json",
      saved_at: "2026-12-02T09:00:00.000Z",
    });
  });
});
