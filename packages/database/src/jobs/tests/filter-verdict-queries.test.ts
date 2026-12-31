import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import {
  hasFilteredVerdict,
  hasRuleVerdict,
  insertFilterVerdict,
  type NewFilterVerdict,
} from "../filter-verdict-queries.ts";
import { insertPosting } from "../posting-queries.ts";

const AT = "2026-12-11T12:00:00.000Z";

let database: Database;
let postingId: number;
let profileVersionId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = insertPosting(database, {
    canonicalKey: "a",
    title: "Title a",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: AT,
    lastSeenAt: AT,
  }).id;
  profileVersionId = insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: AT,
  }).id;
});

afterEach(() => {
  database.close();
});

function verdict(overrides: Partial<NewFilterVerdict> = {}): NewFilterVerdict {
  return {
    postingId,
    profileVersionId,
    rule: "salary",
    outcome: "pass",
    reason: "No pay shown.",
    createdAt: AT,
    ...overrides,
  };
}

function rows() {
  return database
    .prepare("SELECT * FROM filter_verdict ORDER BY id")
    .all() as Record<string, unknown>[];
}

describe("insertFilterVerdict", () => {
  test("stores the rule, outcome, reason, profile version and time", () => {
    insertFilterVerdict(
      database,
      verdict({ outcome: "filtered", reason: "Why." }),
    );

    expect(rows()).toEqual([
      {
        id: 1,
        posting_id: postingId,
        profile_version_id: profileVersionId,
        rule: "salary",
        outcome: "filtered",
        reason: "Why.",
        created_at: AT,
      },
    ]);
  });

  test("stores a null profile version when there is none", () => {
    insertFilterVerdict(database, verdict({ profileVersionId: undefined }));

    expect(rows()).toMatchObject([{ profile_version_id: null }]);
  });

  test("adds no row for the same posting, rule and profile version, and keeps the first", () => {
    insertFilterVerdict(database, verdict({ reason: "First." }));
    insertFilterVerdict(
      database,
      verdict({ outcome: "filtered", reason: "Second." }),
    );

    expect(rows()).toMatchObject([{ outcome: "pass", reason: "First." }]);
  });

  test("adds no row for the same posting and rule with no profile version, though a null is never equal to another", () => {
    insertFilterVerdict(database, verdict({ profileVersionId: undefined }));
    insertFilterVerdict(database, verdict({ profileVersionId: undefined }));

    expect(rows()).toHaveLength(1);
  });

  test("adds a row for another rule, another profile version, or none against one", () => {
    insertFilterVerdict(database, verdict());
    insertFilterVerdict(database, verdict({ rule: "closed" }));
    insertFilterVerdict(database, verdict({ profileVersionId: undefined }));
    const later = insertProfileVersion(database, {
      body: "Changed.",
      minimumSalaryCents: undefined,
      createdAt: AT,
    }).id;
    insertFilterVerdict(database, verdict({ profileVersionId: later }));

    expect(rows()).toHaveLength(4);
  });
});

describe("hasFilteredVerdict", () => {
  test("is false for a posting with no verdict", () => {
    expect(hasFilteredVerdict(database, postingId)).toBe(false);
  });

  test("is false when every verdict passes", () => {
    insertFilterVerdict(database, verdict());
    insertFilterVerdict(database, verdict({ rule: "closed" }));

    expect(hasFilteredVerdict(database, postingId)).toBe(false);
  });

  test("is true when any verdict is filtered", () => {
    insertFilterVerdict(database, verdict());
    insertFilterVerdict(
      database,
      verdict({ rule: "closed", outcome: "filtered" }),
    );

    expect(hasFilteredVerdict(database, postingId)).toBe(true);
  });

  test("is false for another posting's filtered verdict", () => {
    insertFilterVerdict(database, verdict({ outcome: "filtered" }));

    expect(hasFilteredVerdict(database, postingId + 1)).toBe(false);
  });
});

describe("hasRuleVerdict", () => {
  test("is false before the rule has given a verdict", () => {
    expect(
      hasRuleVerdict(database, postingId, "location", profileVersionId),
    ).toBe(false);
  });

  test("is true for the same posting, rule and profile version, whatever the outcome", () => {
    insertFilterVerdict(
      database,
      verdict({ rule: "location", outcome: "filtered" }),
    );

    expect(
      hasRuleVerdict(database, postingId, "location", profileVersionId),
    ).toBe(true);
  });

  test("is false for another rule, posting or profile version, or none", () => {
    insertFilterVerdict(database, verdict({ rule: "location" }));
    const later = insertProfileVersion(database, {
      body: "Changed.",
      minimumSalaryCents: undefined,
      createdAt: AT,
    }).id;

    expect(
      hasRuleVerdict(database, postingId, "closed", profileVersionId),
    ).toBe(false);
    expect(
      hasRuleVerdict(database, postingId + 1, "location", profileVersionId),
    ).toBe(false);
    expect(hasRuleVerdict(database, postingId, "location", later)).toBe(false);
    expect(hasRuleVerdict(database, postingId, "location", undefined)).toBe(
      false,
    );
  });

  test("treats no profile version as one version", () => {
    insertFilterVerdict(
      database,
      verdict({ rule: "location", profileVersionId: undefined }),
    );

    expect(hasRuleVerdict(database, postingId, "location", undefined)).toBe(
      true,
    );
  });
});
