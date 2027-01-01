import { countJobPageReadsByWeek } from "@job-finder/database/job-page-read-counts";
import { openTestDatabase } from "@job-finder/database/test-database";
import { describe, expect, test } from "vitest";
import { seedListingTries } from "../seed-listing-tries.ts";
import { seedProfile } from "../seed-other-tables.ts";
import { PICTURED_BOARD_READS, PICTURED_SITES } from "./pictured-tries.ts";

describe("the seeded tries", () => {
  test.each([
    ["at a week's first moment", "2026-12-27T00:00:00.000Z"],
    ["at a week's last moment", "2027-01-02T23:59:59.999Z"],
  ])("give the card's numbers in all four weeks, %s", (_name, moment) => {
    const database = openTestDatabase();
    const now = new Date(moment);

    seedListingTries(database, seedProfile(database).id, now);

    const counts = countJobPageReadsByWeek(database, now, "UTC");
    database.close();
    expect(counts.boardReadCounts).toEqual(PICTURED_BOARD_READS);
    expect(counts.sites).toEqual(PICTURED_SITES);
  });
});
