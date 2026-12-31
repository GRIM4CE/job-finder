import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { setCompanyAgency } from "../agency-queries.ts";
import { setHidingAgencies } from "../search-setting-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import { insertFilterVerdict } from "../filter-verdict-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
  saveListingRead,
} from "../listing-queries.ts";
import { insertPosting } from "../posting-queries.ts";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  insertSavedJob,
} from "../saved-job-queries.ts";
import { insertScore, queueScorePosting } from "../score-queries.ts";
import { addPosting, LATER, SAVED_AT, saveNew } from "./saved-job-state.ts";

const UNKNOWN_ID = 999;
const REASONS = {
  canDo: "Your work covers it.",
  wantIt: "The team fits.",
  worthApplying: "Pay is above your minimum.",
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProfile(): number {
  return insertProfileVersion(database, {
    body: "Builds web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  }).id;
}

function score(postingId: number, profileVersionId: number, worth: number) {
  insertScore(database, {
    postingId,
    profileVersionId,
    canDo: worth + 1,
    wantIt: worth + 2,
    worthApplying: worth,
    reasons: REASONS,
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
    summary: `Summary ${String(worth)}.`,
  });
}

function savedReadJob(key: string): { postingId: number; savedJobId: number } {
  const posting = insertPosting(database, {
    canonicalKey: key,
    title: "Product Engineer",
    company: "Quillfeather",
    location: "Remote",
    url: `https://jobs.example.com/${key}`,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  insertWaitingListing(database, posting.id, SAVED_AT);
  saveListingRead(
    database,
    posting.id,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: 12_000_000,
      salaryMaximumCents: 15_000_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
      description: "Line one.\nLine two.",
      industry: "Software",
      postedAt: "2026-12-09T08:00:00.000Z",
    },
    SAVED_AT,
  );
  const saved = insertSavedJob(database, posting.id, SAVED_AT);
  if (saved === undefined) {
    throw new Error("the posting was not saved");
  }
  return { postingId: posting.id, savedJobId: saved.id };
}

describe("findJobDetails", () => {
  test("returns the posting, listing, score and saved job fields of a saved job with everything", () => {
    const { postingId, savedJobId } = savedReadJob("everything");
    score(postingId, addProfile(), 80);

    const details = findJobDetails(database, postingId);

    expect(details).toMatchObject({
      id: postingId,
      title: "Product Engineer",
      company: "Quillfeather",
      location: "Remote",
      url: "https://jobs.example.com/everything",
      first_seen_at: SAVED_AT,
      read_status: "read",
      industry: "Software",
      posted_at: "2026-12-09T08:00:00.000Z",
      description: "Line one.\nLine two.",
      salary_minimum_cents: 12_000_000,
      salary_maximum_cents: 15_000_000,
      salary_period: "year",
      salary_currency: "USD",
      can_do: 81,
      want_it: 82,
      worth_applying: 80,
      reasons: JSON.stringify(REASONS),
      summary: "Summary 80.",
      savedJob: {
        id: savedJobId,
        posting_id: postingId,
        status: "saved",
        origin: "app",
      },
    });
    expect(details).not.toHaveProperty("tech_tags");
  });

  test("takes the latest of two scores", () => {
    const { postingId } = savedReadJob("two-scores");
    score(postingId, addProfile(), 50);
    score(postingId, addProfile(), 80);

    expect(findJobDetails(database, postingId)).toMatchObject({
      worth_applying: 80,
      summary: "Summary 80.",
    });
  });

  test("gives null for a job with no score", () => {
    const { postingId } = savedReadJob("unscored");

    expect(findJobDetails(database, postingId)).toMatchObject({
      can_do: null,
      want_it: null,
      worth_applying: null,
      reasons: null,
      summary: null,
    });
  });

  test("gives null for a score with no summary", () => {
    const { postingId } = savedReadJob("bare");
    insertScore(database, {
      postingId,
      profileVersionId: addProfile(),
      canDo: 70,
      wantIt: 71,
      worthApplying: 72,
      reasons: REASONS,
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: SAVED_AT,
    });

    expect(findJobDetails(database, postingId)).toMatchObject({
      worth_applying: 72,
      summary: null,
    });
  });

  test("gives null for the listing fields of a read listing that has none, and of a posting with no listing", () => {
    const bare = saveNew(database, "bare-listing");
    const posting = insertPosting(database, {
      canonicalKey: "no-listing",
      title: "No Listing",
      company: "Quillfeather",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    insertSavedJob(database, posting.id, SAVED_AT);

    expect(findJobDetails(database, bare.posting_id)).toMatchObject({
      read_status: "read",
      industry: null,
      posted_at: null,
      description: null,
      salary_minimum_cents: null,
      salary_maximum_cents: null,
      salary_period: null,
      salary_currency: null,
    });
    expect(findJobDetails(database, posting.id)).toMatchObject({
      location: null,
      url: null,
      read_status: null,
      industry: null,
      description: null,
      salary_minimum_cents: null,
    });
  });

  test("gives the read status of a waiting listing and of a missing one", () => {
    const waiting = insertPosting(database, {
      canonicalKey: "waiting",
      title: "Waiting",
      company: "Quillfeather",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    insertWaitingListing(database, waiting.id, SAVED_AT);
    insertSavedJob(database, waiting.id, SAVED_AT);
    const missing = saveNew(database, "missing");
    markListingMissing(
      database,
      missing.posting_id,
      "No reader could read it.",
    );

    expect(findJobDetails(database, waiting.id)?.read_status).toBe("waiting");
    expect(findJobDetails(database, missing.posting_id)?.read_status).toBe(
      "missing",
    );
  });

  test("returns the saved job with its status after a move", () => {
    const saved = saveNew(database, "moved");
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "rejected",
      at: LATER,
      recordedAt: LATER,
    });

    expect(findJobDetails(database, saved.posting_id)?.savedJob).toMatchObject({
      id: saved.id,
      status: "rejected",
      closed_from: "saved",
    });
  });

  test("returns undefined for a dismissed job and for one that does not exist", () => {
    const dismissed = saveNew(database, "dismissed");
    changeSavedJobStatus(database, {
      savedJobId: dismissed.id,
      postingId: dismissed.posting_id,
      status: "dismissed",
      at: LATER,
      recordedAt: LATER,
    });
    const dismissedFromNew = addPosting(database, "dismissed-from-new");
    insertDismissedJob(database, dismissedFromNew.id, LATER);

    expect(findJobDetails(database, dismissed.posting_id)).toBeUndefined();
    expect(findJobDetails(database, dismissedFromNew.id)).toBeUndefined();
    expect(findJobDetails(database, UNKNOWN_ID)).toBeUndefined();
  });
});

describe("findJobDetails for a job that is not saved", () => {
  function unsavedPosting(key: string) {
    return insertPosting(database, {
      canonicalKey: key,
      title: `Title ${key}`,
      company: "Quillfeather",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
  }

  test("returns a job that was read and passed the filter, with no saved job", () => {
    const posting = addPosting(database, "listed");
    score(posting.id, addProfile(), 54);

    const details = findJobDetails(database, posting.id);

    expect(details).toMatchObject({
      id: posting.id,
      read_status: "read",
      worth_applying: 54,
    });
    expect(details?.savedJob).toBeUndefined();
  });

  test("returns it at any age, long after it left the lists on New", () => {
    const posting = addPosting(database, "old");
    database
      .prepare("UPDATE posting SET first_seen_at = ? WHERE id = ?")
      .run("2026-01-05T00:00:00.000Z", posting.id);

    expect(findJobDetails(database, posting.id)?.id).toBe(posting.id);
  });

  test("returns a job read and passed with no score", () => {
    const posting = addPosting(database, "unscored");

    expect(findJobDetails(database, posting.id)).toMatchObject({
      worth_applying: null,
    });
  });

  test("returns undefined for a job with one filtered verdict among passing ones", () => {
    const posting = addPosting(database, "filtered");
    insertFilterVerdict(database, {
      postingId: posting.id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Cannot apply from here.",
      createdAt: SAVED_AT,
    });

    expect(findJobDetails(database, posting.id)).toBeUndefined();
  });

  test("returns undefined for a read job with no filter verdict yet", () => {
    const posting = unsavedPosting("unchecked");
    insertWaitingListing(database, posting.id, SAVED_AT);
    saveListingRead(
      database,
      posting.id,
      {
        reader: "built_in",
        isOpen: true,
        locationText: undefined,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description: undefined,
        industry: undefined,
        postedAt: undefined,
      },
      SAVED_AT,
    );

    expect(findJobDetails(database, posting.id)).toBeUndefined();
  });

  test("returns undefined for a job whose listing was never tried or is not stored", () => {
    const waiting = unsavedPosting("waiting");
    insertWaitingListing(database, waiting.id, SAVED_AT);
    const noListing = unsavedPosting("no-listing");

    expect(findJobDetails(database, waiting.id)).toBeUndefined();
    expect(findJobDetails(database, noListing.id)).toBeUndefined();
  });

  test("returns a saved job that was filtered, because a saved job has a page in every status but dismissed", () => {
    const saved = saveNew(database, "saved-then-filtered");
    insertFilterVerdict(database, {
      postingId: saved.posting_id,
      profileVersionId: undefined,
      rule: "location",
      outcome: "filtered",
      reason: "Cannot apply from here.",
      createdAt: SAVED_AT,
    });

    expect(findJobDetails(database, saved.posting_id)?.savedJob?.id).toBe(
      saved.id,
    );
  });
});

describe("findJobDetails while agencies are hidden", () => {
  test("returns an agency's job, because the setting only filters the lists", () => {
    const posting = addPosting(database, "lumen staffing|listed");
    setCompanyAgency(database, {
      postingId: posting.id,
      isAgency: true,
      now: SAVED_AT,
    });
    setHidingAgencies(database, true);

    expect(findJobDetails(database, posting.id)).toMatchObject({
      id: posting.id,
      is_agency: 1,
    });
  });
});

describe("findJobDetails and the score", () => {
  function setNewestScoreTask(postingId: number, status: string): void {
    queueScorePosting(database, postingId, new Date(SAVED_AT));
    database
      .prepare(
        `UPDATE task SET status = ?
          WHERE id = (SELECT max(id) FROM task WHERE kind = 'score_posting')`,
      )
      .run(status);
  }

  test("gives no task status and no profile for a job with neither", () => {
    const posting = addPosting(database, "bare");

    expect(findJobDetails(database, posting.id)).toMatchObject({
      score_task_status: null,
      has_profile: 0,
    });
  });

  test("gives the status of the newest score task, and that a profile exists", () => {
    const posting = addPosting(database, "tasks");
    addProfile();
    setNewestScoreTask(posting.id, "failed");
    setNewestScoreTask(posting.id, "running");

    expect(findJobDetails(database, posting.id)).toMatchObject({
      score_task_status: "running",
      has_profile: 1,
    });
  });

  test("gives them for a saved job too, and ignores the tasks of another posting", () => {
    const saved = saveNew(database, "saved-tasks");
    const other = addPosting(database, "other");
    setNewestScoreTask(other.id, "queued");
    setNewestScoreTask(saved.posting_id, "done");

    expect(findJobDetails(database, saved.posting_id)?.score_task_status).toBe(
      "done",
    );
  });
});
