import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import { findLatestProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  listDismissedRoles,
  listSuggestedRoles,
} from "@job-finder/database/suggested-role-queries";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

let database: Database;
let close: () => void;

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

// As About you leaves them out, so these are what its card lists.
function shownRoles(): string[] {
  const bank = getNewestBankVersion(database);
  const version = findLatestProfileVersion(database);
  const picks = version === undefined ? undefined : picksOf(version);
  const taken = new Set(
    [
      ...(picks?.rolesWanted ?? []),
      ...(picks?.rolesRuledOut ?? []),
      ...listDismissedRoles(database).map((role) => role.name),
    ].map((name) => name.toLowerCase()),
  );
  return listSuggestedRoles(database, bank?.id ?? 0)
    .map((role) => role.name)
    .filter((name) => !taken.has(name.toLowerCase()));
}

describe("the seeded suggested roles", () => {
  it("shows several suggested roles on About you, made by the task", () => {
    expect(shownRoles()).toEqual([
      "Product engineer",
      "Growth engineer",
      "Developer experience engineer",
      "Full stack engineer",
      "Accessibility engineer",
      "AI engineer",
    ]);
    expect(
      database
        .prepare("SELECT status FROM task WHERE kind = 'suggest_roles'")
        .all()
        .map((row) => row.status),
    ).toEqual(["done"]);
  });

  it("has two other dismissed roles, the last dismissed first", () => {
    expect(listDismissedRoles(database).map((role) => role.name)).toEqual([
      "Solutions engineer",
      "Technical writer",
    ]);
  });
});
