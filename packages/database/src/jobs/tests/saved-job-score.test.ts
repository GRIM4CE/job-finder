import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertPosting } from "../posting-queries.ts";
import { insertSavedJob, listSavedJobs } from "../saved-job-queries.ts";
import { findJobDetails } from "../job-details-queries.ts";
import { insertScore } from "../score-queries.ts";
import { addPosting, SAVED_AT, saveNew } from "./saved-job-state.ts";

const LIMIT = 10;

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

function score(
  postingId: number,
  profileVersionId: number,
  worthApplying: number,
  extra: { summary?: string; companyLabel?: string } = {},
): void {
  insertScore(database, {
    postingId,
    profileVersionId,
    canDo: worthApplying + 1,
    wantIt: worthApplying + 2,
    worthApplying,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
    ...extra,
  });
}

describe("listSavedJobs with a score and a listing", () => {
  test("returns the numbers and summary of the latest of two scores, and the listing's industry, with no score tags", () => {
    const saved = saveNew(database, "scored");
    const first = addProfile();
    const second = addProfile();
    score(saved.posting_id, first, 50, { summary: "Old." });
    score(saved.posting_id, second, 80, { summary: "Build the editor." });
    database
      .prepare("UPDATE listing SET industry = ? WHERE posting_id = ?")
      .run("Software", saved.posting_id);

    const [job] = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(job).toMatchObject({
      industry: "Software",
      can_do: 81,
      want_it: 82,
      worth_applying: 80,
      summary: "Build the editor.",
    });
    expect(job).not.toHaveProperty("tech_tags");
    expect(listSavedJobs(database, "saved", { limit: LIMIT })).toHaveLength(1);
    const details = findJobDetails(database, saved.posting_id);
    expect(details).toMatchObject({ worth_applying: 80 });
    expect(details).not.toHaveProperty("tech_tags");
  });

  test("returns null for every score field of a job with no score, and a null summary for a score that has none", () => {
    const unscored = saveNew(database, "unscored");
    const bare = saveNew(database, "bare");
    score(bare.posting_id, addProfile(), 70);

    const jobs = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(jobs.find((job) => job.id === unscored.id)).toMatchObject({
      can_do: null,
      want_it: null,
      worth_applying: null,
      summary: null,
    });
    expect(jobs.find((job) => job.id === bare.id)).toMatchObject({
      worth_applying: 70,
      summary: null,
    });
  });

  test("returns a null industry for a job with no listing, and still lists it", () => {
    const posting = insertPosting(database, {
      canonicalKey: "no-listing",
      title: "No Listing",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    insertSavedJob(database, posting.id, SAVED_AT);
    addPosting(database, "unsaved");

    const jobs = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      title: "No Listing",
      industry: null,
      worth_applying: null,
    });
  });
});

describe("listSavedJobs with a company label", () => {
  test("returns the latest score's label, null when it has none or there is no score, and the listing's industry either way", () => {
    const labeled = saveNew(database, "labeled");
    const dropped = saveNew(database, "dropped");
    saveNew(database, "unscored");
    database.prepare("UPDATE listing SET industry = 'Software'").run();
    const first = addProfile();
    const second = addProfile();
    score(labeled.posting_id, first, 50, { companyLabel: "Payroll software" });
    score(labeled.posting_id, second, 80, { companyLabel: "Hospital network" });
    score(dropped.posting_id, first, 50, { companyLabel: "Payroll software" });
    score(dropped.posting_id, second, 80);

    const jobs = listSavedJobs(database, "saved", { limit: LIMIT });

    expect(
      Object.fromEntries(
        jobs.map((job) => [job.title, [job.company_label, job.industry]]),
      ),
    ).toEqual({
      "Title labeled": ["Hospital network", "Software"],
      "Title dropped": [null, "Software"],
      "Title unscored": [null, "Software"],
    });
  });
});
