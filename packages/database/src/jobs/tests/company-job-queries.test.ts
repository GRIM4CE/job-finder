import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { listScoredCompanyJobs } from "../company-job-queries.ts";
import { saveOwnerListing } from "../owner-listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  insertSavedJob,
} from "../saved-job-queries.ts";
import { insertScore } from "../score-queries.ts";

const COMPANY = "Copperline Maps, Inc.";
const SEEN_AT = "2026-12-05T10:00:00.000Z";
const LATER_SEEN_AT = "2026-12-06T10:00:00.000Z";
const LATEST_SEEN_AT = "2026-12-07T10:00:00.000Z";
const SCORED_AT = "2026-12-08T10:00:00.000Z";
const SAVED_AT = "2026-12-09T10:00:00.000Z";
const APPLIED_AT = "2026-12-10T10:00:00.000Z";
const DISMISSED_AT = "2026-12-11T10:00:00.000Z";
const TYPED_AT = "2026-12-12T10:00:00.000Z";
const SCORED_AGAIN_AT = "2026-12-13T10:00:00.000Z";

let database: Database;
let profileVersionId: number;

beforeEach(() => {
  database = openTestDatabase();
  profileVersionId = insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: 15_000_000,
    createdAt: SEEN_AT,
  }).id;
});

afterEach(() => {
  database.close();
});

function addJob(title: string, company = COMPANY, seenAt = SEEN_AT): number {
  return insertPosting(database, {
    canonicalKey: canonicalKey(company, title),
    title,
    company,
    location: "Remote",
    url: undefined,
    firstSeenAt: seenAt,
    lastSeenAt: seenAt,
  }).id;
}

function score(
  postingId: number,
  worthApplying = 70,
  createdAt = SCORED_AT,
  versionId = profileVersionId,
): void {
  insertScore(database, {
    postingId,
    profileVersionId: versionId,
    canDo: 91,
    wantIt: 86,
    worthApplying,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt,
  });
}

function addScoredJob(
  title: string,
  company = COMPANY,
  seenAt = SEEN_AT,
): number {
  const id = addJob(title, company, seenAt);
  score(id);
  return id;
}

function typeText(postingId: number, company: string): void {
  const isSaved = saveOwnerListing(
    database,
    {
      postingId,
      url: null,
      title: "Typed title",
      company,
      description: "A typed description.",
      readStatus: "typed",
    },
    new Date(TYPED_AT),
  );
  expect(isSaved).toBe(true);
}

function idsAt(postingId: number): number[] {
  return listScoredCompanyJobs(database, postingId).map((job) => job.id);
}

describe("listScoredCompanyJobs", () => {
  test("leaves out the job itself and a job of another company, whatever the punctuation of a name", () => {
    const viewed = addScoredJob("Viewed", "copperline maps inc");
    const mate = addScoredJob("Mate");
    addScoredJob("Elsewhere", "Harborlight");

    expect(idsAt(viewed)).toEqual([mate]);
    expect(idsAt(999)).toEqual([]);
  });

  test("leaves out a job with no score, and one whose only score was made before the owner's text was saved", () => {
    const viewed = addJob("Viewed");
    addJob("Unscored");
    const outdated = addScoredJob("Typed since");
    typeText(outdated, COMPANY);

    expect(idsAt(viewed)).toEqual([]);

    const again = insertProfileVersion(database, {
      body: "Eleven years building web products.",
      minimumSalaryCents: 15_000_000,
      createdAt: SCORED_AGAIN_AT,
    }).id;
    score(outdated, 60, SCORED_AGAIN_AT, again);

    expect(listScoredCompanyJobs(database, viewed)).toMatchObject([
      { id: outdated, worth_applying: 60 },
    ]);
  });

  test("matches a job by the company the owner typed for it", () => {
    const viewed = addJob("Viewed");
    const typed = addJob("Typed", "Another Name");
    typeText(typed, COMPANY);
    score(typed, 70, SCORED_AGAIN_AT);

    expect(idsAt(viewed)).toEqual([typed]);
  });

  test("gives the facts, and for a saved and a dismissed job the status and the time of its latest status event", () => {
    const viewed = addJob("Viewed");
    const fresh = addScoredJob("Fresh", COMPANY, LATEST_SEEN_AT);
    const applied = addScoredJob("Applied", COMPANY, LATER_SEEN_AT);
    const saved = insertSavedJob(database, applied, SAVED_AT);
    changeSavedJobStatus(database, {
      savedJobId: saved?.id ?? 0,
      postingId: applied,
      status: "applied",
      at: APPLIED_AT,
      recordedAt: APPLIED_AT,
    });
    const dismissed = addScoredJob("Dismissed");
    insertDismissedJob(database, dismissed, DISMISSED_AT);

    expect(
      listScoredCompanyJobs(database, viewed).map((job) => ({ ...job })),
    ).toEqual([
      {
        id: fresh,
        title: "Fresh",
        location: "Remote",
        first_seen_at: LATEST_SEEN_AT,
        can_do: 91,
        want_it: 86,
        worth_applying: 70,
        status: null,
        status_event_at: null,
      },
      expect.objectContaining({
        id: applied,
        status: "applied",
        status_event_at: APPLIED_AT,
      }),
      expect.objectContaining({
        id: dismissed,
        status: "dismissed",
        status_event_at: DISMISSED_AT,
      }),
    ]);
  });

  test("gives the newest first, and of two first seen together the later one", () => {
    const viewed = addJob("Viewed");
    const older = addScoredJob("Older");
    const newest = addScoredJob("Newest", COMPANY, LATEST_SEEN_AT);
    const olderTwin = addScoredJob("Older twin", COMPANY, LATER_SEEN_AT);
    const newerTwin = addScoredJob("Newer twin", COMPANY, LATER_SEEN_AT);

    expect(idsAt(viewed)).toEqual([newest, newerTwin, olderTwin, older]);
  });
});
