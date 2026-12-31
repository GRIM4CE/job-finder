import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { setCompanyAgency } from "../agency-queries.ts";
import { listCompanyApplications } from "../company-application-queries.ts";
import { postingTextHash } from "../deep-read-queries.ts";
import { findJobDetails, findReplaceableJob } from "../job-details-queries.ts";
import { findListing } from "../listing-queries.ts";
import { findOwnerListing } from "../owner-listing-queries.ts";
import { findPostingById, insertPosting } from "../posting-queries.ts";
import { findLatestPostingByCanonicalKey } from "../reposted-job-queries.ts";
import { insertDismissedJob, insertSavedJob } from "../saved-job-queries.ts";
import {
  addNeverRead,
  addPassed,
  COMPANY_KEY,
  filterOut,
  replace,
  REPLACED_AT,
  tasksOf,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { rowsOf, SAVED_AT } from "./saved-job-state.ts";

const NOW_TEXT = REPLACED_AT.toISOString();
const EARLIER = new Date("2026-12-10T09:45:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function everything() {
  return ["posting", "listing", "owner_listing", "task"].map((table) =>
    rowsOf(database, table),
  );
}

describe("saveOwnerListing", () => {
  test("stores the typed text and writes the title and company to the posting", () => {
    const id = addPassed(database);
    expect(replace(database, id, { company: "Northwind Labs" })).toBe(true);
    expect(findOwnerListing(database, id)).toEqual({
      posting_id: id,
      read_status: "typed",
      url: null,
      description: TYPED_TEXT,
      text_hash: postingTextHash(TYPED_TEXT),
      company_key: null,
      last_error: null,
      updated_at: NOW_TEXT,
    });
    expect(findPostingById(database, id)).toMatchObject({
      title: "Design Systems Engineer",
      company: "Northwind Labs",
    });
  });

  test("overwrites the row when the posting is replaced again", () => {
    const id = addPassed(database);
    replace(database, id);
    replace(database, id, { description: "A second text." });
    expect(rowsOf(database, "owner_listing")).toHaveLength(1);
    expect(findOwnerListing(database, id)?.description).toBe("A second text.");
  });

  test("keeps the canonical key, so the same alert finds the job again, and leaves the company's other postings with their name", () => {
    const id = addPassed(database);
    const other = addPassed(database, "other");
    const key = `${COMPANY_KEY}|editor`;
    replace(database, id, { title: "Another", company: "Harborlight" });
    expect(findPostingById(database, id)).toMatchObject({
      title: "Another",
      company: "Harborlight",
      canonical_key: key,
    });
    expect(findLatestPostingByCanonicalKey(database, key)?.id).toBe(id);
    expect(findPostingById(database, other)?.company).toBe("Northwind Labs");
  });

  test("sets the company's key only while it differs from the posting's", () => {
    const id = addPassed(database);
    replace(database, id, { company: "Harborlight, Inc." });
    expect(findOwnerListing(database, id)?.company_key).toBe("harborlight inc");
    replace(database, id, { company: "NORTHWIND  LABS" });
    expect(findOwnerListing(database, id)?.company_key).toBeNull();
  });

  test("adds a waiting listing row for a posting that has none", () => {
    const { id } = insertPosting(database, {
      canonicalKey: `${COMPANY_KEY}|bare`,
      title: "Frontend Engineer",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    replace(database, id);
    expect(findListing(database, id)?.read_status).toBe("waiting");
  });

  test("queues the filter past the budget for a posting never filtered", () => {
    const id = addNeverRead(database);
    replace(database, id);
    expect(tasksOf(database)).toEqual([
      {
        kind: "filter_posting",
        status: "queued",
        payload: { postingId: id, ignoreBudget: true },
        runAfter: NOW_TEXT,
      },
    ]);
  });

  test("queues only the read past the budget for a filtered posting that passed", () => {
    const id = addPassed(database);
    database.exec("DELETE FROM task");
    replace(database, id);
    expect(tasksOf(database)).toEqual([
      {
        kind: "deep_read_posting",
        status: "queued",
        payload: { postingId: id, ignoreBudget: true },
        runAfter: NOW_TEXT,
      },
    ]);
  });

  test.each(["filter_posting", "deep_read_posting"])(
    "makes a queued %s task due now and past the budget, and adds no second",
    (kind) => {
      const id =
        kind === "filter_posting"
          ? addNeverRead(database)
          : addPassed(database);
      database.exec("DELETE FROM task");
      database
        .prepare(
          `INSERT INTO task (kind, payload, status, run_after, created_at)
           VALUES (?, ?, 'queued', '2027-01-01T00:00:00.000Z', ?)`,
        )
        .run(kind, JSON.stringify({ postingId: id }), SAVED_AT);
      replace(database, id);
      expect(tasksOf(database)).toEqual([
        {
          kind,
          status: "queued",
          payload: { postingId: id, ignoreBudget: true },
          runAfter: NOW_TEXT,
        },
      ]);
    },
  );

  test("adds a task beside one that is running", () => {
    const id = addPassed(database);
    database.exec("DELETE FROM task");
    replace(database, id, {}, EARLIER);
    database.exec("UPDATE task SET status = 'running'");
    replace(database, id);
    expect(tasksOf(database).map((task) => task.status)).toEqual([
      "running",
      "queued",
    ]);
  });
});

describe("saveOwnerListing, refused", () => {
  test.each([
    ["saved", (id: number) => insertSavedJob(database, id, SAVED_AT)],
    ["dismissed", (id: number) => insertDismissedJob(database, id, SAVED_AT)],
    ["filtered", (id: number) => filterOut(database, id)],
  ])("returns false and changes nothing for a %s job", (_name, decide) => {
    const id = addPassed(database);
    decide(id);
    const before = everything();
    expect(replace(database, id, { company: "Harborlight" })).toBe(false);
    expect(everything()).toEqual(before);
    expect(findReplaceableJob(database, id)).toBeUndefined();
  });

  test("returns false for an id with no posting", () => {
    expect(replace(database, 999)).toBe(false);
    expect(findReplaceableJob(database, 999)).toBeUndefined();
  });
});

describe("a replaced job's page", () => {
  test("opens for replacing, and has its unread page, when no page could be read", () => {
    const id = addNeverRead(database);
    expect(findJobDetails(database, id)?.read_status).toBe("missing");
    expect(findReplaceableJob(database, id)?.id).toBe(id);
  });

  test("opens for replacing when its listing was never tried, though the job has no page yet", () => {
    const id = addNeverRead(database);
    database
      .prepare("UPDATE listing SET read_status = 'waiting', last_error = NULL")
      .run();
    expect(findJobDetails(database, id)).toBeUndefined();
    expect(findReplaceableJob(database, id)?.id).toBe(id);
  });

  test("is there from the save, as a read listing with the typed text", () => {
    const id = addNeverRead(database);
    replace(database, id);
    expect(findJobDetails(database, id)).toMatchObject({
      read_status: "read",
      description: TYPED_TEXT,
      location: "Remote",
      industry: null,
      posted_at: null,
    });
  });

  test("is gone once a rule filters the job out", () => {
    const id = addNeverRead(database);
    replace(database, id);
    filterOut(database, id);
    expect(findJobDetails(database, id)).toBeUndefined();
  });
});

describe("the company of a replaced job", () => {
  function applicationsSeenFrom(postingId: number) {
    return listCompanyApplications(database, postingId).map(
      (application) => application.title,
    );
  }

  function apply(postingId: number): void {
    insertSavedJob(database, postingId, SAVED_AT);
    database
      .prepare("UPDATE saved_job SET status = 'applied' WHERE posting_id = ?")
      .run(postingId);
    database
      .prepare(
        `INSERT INTO status_event (saved_job_id, to_status, at, recorded_at)
         SELECT id, 'applied', ?, ? FROM saved_job WHERE posting_id = ?`,
      )
      .run(SAVED_AT, SAVED_AT, postingId);
  }

  function addApplicationAt(company: string): void {
    const { id } = insertPosting(database, {
      canonicalKey: `${company.toLowerCase()}|applied role`,
      title: `Role at ${company}`,
      company,
      location: undefined,
      url: undefined,
      firstSeenAt: SAVED_AT,
      lastSeenAt: SAVED_AT,
    });
    apply(id);
  }

  test("is the one the applications are matched by, and the old one again when changed back", () => {
    const id = addPassed(database);
    addApplicationAt("Northwind Labs");
    addApplicationAt("Harborlight");
    expect(applicationsSeenFrom(id)).toEqual(["Role at Northwind Labs"]);
    replace(database, id, { company: "Harborlight" });
    expect(applicationsSeenFrom(id)).toEqual(["Role at Harborlight"]);
    replace(database, id, { company: "Northwind Labs" });
    expect(applicationsSeenFrom(id)).toEqual(["Role at Northwind Labs"]);
  });

  test("is matched on the other job of the two as well", () => {
    const applied = addPassed(database);
    const viewed = addPassed(database, "other");
    replace(database, applied, { company: "Harborlight" });
    apply(applied);
    expect(applicationsSeenFrom(viewed)).toEqual([]);
  });

  test("is the one the owner's agency choice follows", () => {
    const id = addPassed(database);
    const choose = (isAgency: boolean) =>
      setCompanyAgency(database, {
        postingId: id,
        isAgency,
        now: SAVED_AT,
      });
    const isAgency = () => findJobDetails(database, id)?.is_agency;
    choose(true);
    replace(database, id, { company: "Harborlight" });
    expect(isAgency()).toBe(0);
    choose(true);
    expect(
      database
        .prepare("SELECT company_key FROM company_agency ORDER BY company_key")
        .all()
        .map((row) => row.company_key),
    ).toEqual(["harborlight", COMPANY_KEY]);
    expect(isAgency()).toBe(1);
    // The two companies now differ, so the answer says which is followed.
    choose(false);
    expect(isAgency()).toBe(0);
    replace(database, id, { company: "Northwind Labs" });
    expect(isAgency()).toBe(1);
  });
});
