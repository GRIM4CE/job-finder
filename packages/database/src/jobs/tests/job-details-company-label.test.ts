import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { findJobDetails } from "../job-details-queries.ts";
import { insertScore } from "../score-queries.ts";
import { SAVED_AT, saveNew } from "./saved-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function score(postingId: number, companyLabel: string | undefined): void {
  const profile = insertProfileVersion(database, {
    body: "Builds web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  });
  insertScore(database, {
    postingId,
    profileVersionId: profile.id,
    canDo: 70,
    wantIt: 71,
    worthApplying: 72,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
    companyLabel,
  });
}

describe("findJobDetails, the company label", () => {
  test("gives the latest score's label, null when it has none or there is no score, and the listing's industry either way", () => {
    const { posting_id: postingId } = saveNew(database, "labeled");
    database.prepare("UPDATE listing SET industry = 'Software'").run();
    const facts = () => {
      const job = findJobDetails(database, postingId);
      return [job?.company_label, job?.industry];
    };

    expect(facts()).toEqual([null, "Software"]);
    score(postingId, "Payroll software");
    expect(facts()).toEqual(["Payroll software", "Software"]);
    score(postingId, "Hospital network");
    expect(facts()).toEqual(["Hospital network", "Software"]);
    score(postingId, undefined);
    expect(facts()).toEqual([null, "Software"]);
  });
});
