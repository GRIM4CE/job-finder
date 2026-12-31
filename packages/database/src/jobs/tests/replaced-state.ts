import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
} from "../listing-queries.ts";
import { saveOwnerListing } from "../owner-listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertScore } from "../score-queries.ts";
import { addPosting, SAVED_AT } from "./saved-job-state.ts";

export const REPLACED_AT = new Date("2026-12-10T10:00:00.000Z");
export const COMPANY_KEY = "northwind labs";
export const TYPED_TEXT = "Build the design system every screen is made from.";

// A passed posting with a read listing, under a company key as alerts make it.
export function addPassed(database: Database, role = "editor") {
  return addPosting(database, `${COMPANY_KEY}|${role}`).id;
}

// No page could be read, so it has no filter verdict either.
export function addNeverRead(database: Database, role = "unread"): number {
  const { id } = insertPosting(database, {
    canonicalKey: `${COMPANY_KEY}|${role}`,
    title: "Frontend Engineer",
    company: "Northwind Labs",
    location: "Remote",
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  insertWaitingListing(database, id, SAVED_AT);
  markListingMissing(database, id, "No reader could read the page.");
  return id;
}

export function replace(
  database: Database,
  postingId: number,
  typed: {
    title?: string;
    company?: string;
    description?: string;
  } = {},
  now: Date = REPLACED_AT,
): boolean {
  return saveOwnerListing(
    database,
    {
      postingId,
      url: null,
      title: typed.title ?? "Design Systems Engineer",
      company: typed.company ?? "Northwind Labs",
      description: typed.description ?? TYPED_TEXT,
      readStatus: "typed",
    },
    now,
  );
}

export function filterOut(database: Database, postingId: number): void {
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule: "location",
    outcome: "filtered",
    reason: "Far away.",
    createdAt: SAVED_AT,
  });
}

export function addProfile(database: Database): number {
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: 15_000_000,
    createdAt: SAVED_AT,
  }).id;
}

export function addScore(
  database: Database,
  postingId: number,
  profileVersionId: number,
  createdAt: string = SAVED_AT,
): void {
  insertScore(database, {
    postingId,
    profileVersionId,
    canDo: 40,
    wantIt: 41,
    worthApplying: 42,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    summary: "The old summary.",
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt,
  });
}

export function tasksOf(database: Database) {
  return database
    .prepare("SELECT kind, status, payload, run_after FROM task ORDER BY id")
    .all()
    .map((row) => ({
      kind: String(row.kind),
      status: String(row.status),
      payload: JSON.parse(String(row.payload)) as unknown,
      runAfter: String(row.run_after),
    }));
}
