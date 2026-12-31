import { readFileSync } from "node:fs";
import path from "node:path";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import type { Database } from "@job-finder/database/database-connection";
import { NOW } from "./listing-state.ts";

export const FIXTURE_BANK = path.join(
  import.meta.dirname,
  "../../../packages/portfolio-client/fixtures/first-published-resume.json",
);

// Newer than the fixture's, so that a build started now is made from it.
export function storeChangedBank(database: Database, changes: object): void {
  const file = JSON.parse(readFileSync(FIXTURE_BANK, "utf8")) as object;
  addBankVersionIfNewer(database, {
    fileVersion: "9.0.0",
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: JSON.stringify({ ...file, ...changes }),
  });
}

type BankLocation = {
  readonly city: string;
  readonly region: string;
  readonly countryCode: string;
};

// A copy of the fixture bank, at its own home unless another is given. Only a
// newer version than the newest stored one is kept.
export function storeBank(
  database: Database,
  location?: BankLocation,
  version = "1.0.0",
): void {
  const file = JSON.parse(readFileSync(FIXTURE_BANK, "utf8")) as {
    basics: Record<string, unknown>;
  };
  file.basics.location = location ?? file.basics.location;
  addBankVersionIfNewer(database, {
    fileVersion: version,
    fileModifiedAt: "2026-11-02",
    pulledAt: NOW.toISOString(),
    body: JSON.stringify(file),
  });
  // Its callers are about a posting's tasks, not the rating a copy queues.
  database.exec("DELETE FROM task WHERE kind = 'rate_bullets'");
}
