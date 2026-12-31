import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertProfileVersion } from "../../profile/profile-version-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { insertAgencyMark, setCompanyAgency } from "../agency-queries.ts";
import { insertContractMark } from "../contract-queries.ts";
import {
  insertWaitingListing,
  markListingMissing,
} from "../listing-queries.ts";
import {
  countFeedPostings,
  insertPosting,
  listFeedPostings,
  type PostingFeed,
} from "../posting-queries.ts";
import { countJobsByView } from "../saved-job-queries.ts";
import { insertScore } from "../score-queries.ts";
import {
  isHidingAgencies,
  isHidingContracts,
  readSearchSwitches,
  setHidingAgencies,
  setHidingContracts,
} from "../search-setting-queries.ts";
import {
  countUnverifiedPostings,
  listUnverifiedPostings,
} from "../unverified-posting-queries.ts";
import {
  addPosting,
  rowsOf,
  SAVED_AT,
  saveNew,
  VIEWED_AT,
} from "./saved-job-state.ts";

const CHOSEN_AT = "2026-12-10T10:00:00.000Z";
const LIMIT = 100;
const LOW_SCORE = 40;
const HIGH_SCORE = 80;

type List = PostingFeed | "unverified";
const LISTS: readonly List[] = ["new", "unverified", "low"];

// Companies: a marked Yes, a marked No and one never marked.
const COMPANIES = ["lumen staffing", "harborlight", "copperline maps"] as const;

let database: Database;
let profileId: number;

beforeEach(() => {
  database = openTestDatabase();
  profileId = insertProfileVersion(database, {
    body: "Builds web products.",
    minimumSalaryCents: undefined,
    createdAt: SAVED_AT,
  }).id;
});

afterEach(() => {
  database.close();
});

function addUnverified(key: string): number {
  const { id } = insertPosting(database, {
    canonicalKey: key,
    title: `Title ${key}`,
    company: key,
    location: undefined,
    url: undefined,
    firstSeenAt: SAVED_AT,
    lastSeenAt: SAVED_AT,
  });
  insertWaitingListing(database, id, SAVED_AT);
  markListingMissing(database, id, "The site answered 429.");
  return id;
}

function addScored(key: string, worth: number): number {
  const { id } = addPosting(database, key);
  insertScore(database, {
    postingId: id,
    profileVersionId: profileId,
    canDo: 90,
    wantIt: 90,
    worthApplying: worth,
    reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
    basis: "full_description",
    model: "claude-opus-5-5",
    createdAt: SAVED_AT,
  });
  return id;
}

// One job of each company in each of the three lists.
function seedAllLists(): Readonly<Record<string, number>> {
  const ids: Record<string, number> = {};
  for (const company of COMPANIES) {
    ids[`new ${company}`] = addScored(`${company}|match`, HIGH_SCORE);
    ids[`low ${company}`] = addScored(`${company}|low`, LOW_SCORE);
    ids[`unverified ${company}`] = addUnverified(`${company}|unread`);
  }
  setCompanyAgency(database, {
    postingId: ids["new lumen staffing"],
    isAgency: true,
    now: CHOSEN_AT,
  });
  setCompanyAgency(database, {
    postingId: ids["new harborlight"],
    isAgency: false,
    now: CHOSEN_AT,
  });
  return ids;
}

function keysIn(list: List): string[] {
  const rows =
    list === "unverified"
      ? listUnverifiedPostings(database, VIEWED_AT, LIMIT)
      : listFeedPostings(database, list, VIEWED_AT, { limit: LIMIT }).postings;
  return rows.map((row) => row.canonical_key).toSorted();
}

function countIn(list: List): number {
  return list === "unverified"
    ? countUnverifiedPostings(database, VIEWED_AT)
    : countFeedPostings(database, list, VIEWED_AT);
}

describe("the setting", () => {
  test("is off with no row, and off again after being set to off", () => {
    expect(isHidingAgencies(database)).toBe(false);
    expect(rowsOf(database, "search_setting")).toEqual([]);

    setHidingAgencies(database, true);
    expect(isHidingAgencies(database)).toBe(true);
    setHidingAgencies(database, false);

    expect(isHidingAgencies(database)).toBe(false);
  });

  test("setting the same state twice leaves one row", () => {
    setHidingAgencies(database, true);
    setHidingAgencies(database, true);
    expect(rowsOf(database, "search_setting")).toEqual([
      { id: 1, is_hiding_agencies: 1, is_hiding_contracts: 0 },
    ]);

    setHidingAgencies(database, false);
    setHidingAgencies(database, false);
    expect(rowsOf(database, "search_setting")).toEqual([
      { id: 1, is_hiding_agencies: 0, is_hiding_contracts: 0 },
    ]);
  });

  test("refuses a second row and a value other than 0 and 1", () => {
    expect(() =>
      database.prepare("INSERT INTO search_setting VALUES (2, 1, 0)").run(),
    ).toThrow();
    expect(() =>
      database.prepare("INSERT INTO search_setting VALUES (1, 2, 0)").run(),
    ).toThrow();
  });
});

describe("the two switches", () => {
  test.each([
    ["Hide agencies", setHidingAgencies, true, false],
    ["Hide contracts", setHidingContracts, false, true],
  ])(
    "the first press of %s stores the other as off",
    (_name, set, isAgencies, isContracts) => {
      set(database, true);

      expect(readSearchSwitches(database)).toEqual({
        isHidingAgencies: isAgencies,
        isHidingContracts: isContracts,
      });
      expect(rowsOf(database, "search_setting")).toEqual([
        {
          id: 1,
          is_hiding_agencies: Number(isAgencies),
          is_hiding_contracts: Number(isContracts),
        },
      ]);
    },
  );

  test("a later press of one leaves the other as it is", () => {
    setHidingAgencies(database, true);
    setHidingContracts(database, true);
    expect(isHidingAgencies(database)).toBe(true);
    expect(isHidingContracts(database)).toBe(true);

    setHidingAgencies(database, false);
    expect(isHidingContracts(database)).toBe(true);
    setHidingAgencies(database, true);
    setHidingContracts(database, false);
    expect(isHidingAgencies(database)).toBe(true);
    expect(isHidingContracts(database)).toBe(false);
    expect(rowsOf(database, "search_setting")).toHaveLength(1);
  });
});

// In each list: a job marked a contract, one marked as not and one never marked.
function seedContracts(): Readonly<Record<string, number>> {
  const ids = seedAllLists();
  for (const list of LISTS) {
    for (const [company, isContract] of [
      ["lumen staffing", true],
      ["harborlight", false],
    ] as const) {
      insertContractMark(database, {
        postingId: ids[`${list} ${company}`],
        isContract,
        now: CHOSEN_AT,
      });
    }
  }
  return ids;
}

describe("hiding contracts, in the lists and their counts", () => {
  test.each(LISTS)(
    "%s drops only the job marked a contract while the switch is on",
    (list) => {
      seedContracts();
      const everyJob = COMPANIES.map(
        (company) => `${company}|${keyOf(list)}`,
      ).toSorted();

      expect(keysIn(list)).toEqual(everyJob);
      expect(countIn(list)).toBe(3);

      setHidingContracts(database, true);

      expect(keysIn(list)).toEqual([
        `copperline maps|${keyOf(list)}`,
        `harborlight|${keyOf(list)}`,
      ]);
      expect(countIn(list)).toBe(2);

      setHidingContracts(database, false);

      expect(keysIn(list)).toEqual(everyJob);
      expect(countIn(list)).toBe(3);
    },
  );

  test("countJobsByView follows the lists, and a saved contract job stays", () => {
    seedContracts();
    saveNew(database, "lumen staffing|saved");
    insertContractMark(database, {
      postingId: Number(
        database.prepare("SELECT posting_id FROM saved_job").get()?.posting_id,
      ),
      isContract: true,
      now: CHOSEN_AT,
    });
    const before = countJobsByView(database, VIEWED_AT);

    setHidingContracts(database, true);

    expect(countJobsByView(database, VIEWED_AT)).toEqual({
      ...before,
      new: 2,
      unverified: 2,
      low: 2,
    });
    expect(countJobsByView(database, VIEWED_AT).saved).toBe(1);
  });

  test("each switch hides its own jobs, and both together hide both", () => {
    const ids = seedContracts();
    insertAgencyMark(database, {
      postingId: ids["new copperline maps"],
      isAgency: true,
      now: CHOSEN_AT,
    });
    setCompanyAgency(database, {
      postingId: ids["new lumen staffing"],
      isAgency: false,
      now: CHOSEN_AT,
    });

    setHidingContracts(database, true);
    expect(keysIn("new")).toEqual([
      "copperline maps|match",
      "harborlight|match",
    ]);

    setHidingAgencies(database, true);
    expect(keysIn("new")).toEqual(["harborlight|match"]);
    expect(countIn("new")).toBe(1);

    setHidingContracts(database, false);
    expect(keysIn("new")).toEqual([
      "harborlight|match",
      "lumen staffing|match",
    ]);
  });
});

describe("the lists and their counts", () => {
  test.each(LISTS)(
    "%s holds every company's job with the setting off, and an agency's none with it on",
    (list) => {
      seedAllLists();
      const everyJob = COMPANIES.map((company) => `${company}|${keyOf(list)}`);

      expect(keysIn(list)).toEqual(everyJob.toSorted());
      expect(countIn(list)).toBe(3);

      setHidingAgencies(database, true);

      expect(keysIn(list)).toEqual(
        everyJob.filter((key) => !key.startsWith("lumen staffing")).toSorted(),
      );
      expect(countIn(list)).toBe(2);

      setHidingAgencies(database, false);

      expect(keysIn(list)).toEqual(everyJob.toSorted());
      expect(countIn(list)).toBe(3);
    },
  );

  test("countJobsByView follows the lists, and a saved job from the agency stays", () => {
    seedAllLists();
    saveNew(database, "lumen staffing|saved");
    const before = countJobsByView(database, VIEWED_AT);

    setHidingAgencies(database, true);

    expect(countJobsByView(database, VIEWED_AT)).toEqual({
      ...before,
      new: 2,
      unverified: 2,
      low: 2,
    });
    expect(countJobsByView(database, VIEWED_AT).saved).toBe(1);
  });

  test("a job marked as an agency leaves at the next read, and one marked No comes back", () => {
    const ids = seedAllLists();
    setHidingAgencies(database, true);
    expect(countIn("new")).toBe(2);

    setCompanyAgency(database, {
      postingId: ids["new copperline maps"],
      isAgency: true,
      now: CHOSEN_AT,
    });
    expect(countIn("new")).toBe(1);

    setCompanyAgency(database, {
      postingId: ids["new lumen staffing"],
      isAgency: false,
      now: CHOSEN_AT,
    });
    expect(countIn("new")).toBe(2);
    expect(keysIn("new")).toEqual([
      "harborlight|match",
      "lumen staffing|match",
    ]);
  });

  test("a job the app marked as an agency leaves every list and count while the setting is on, and the owner's No brings it back", () => {
    const ids = seedAllLists();
    for (const list of LISTS) {
      insertAgencyMark(database, {
        postingId: ids[`${list} copperline maps`],
        isAgency: true,
        now: CHOSEN_AT,
      });
    }
    setHidingAgencies(database, true);

    for (const list of LISTS) {
      expect(keysIn(list)).toEqual([`harborlight|${keyOf(list)}`]);
      expect(countIn(list)).toBe(1);
    }

    setCompanyAgency(database, {
      postingId: ids["new copperline maps"],
      isAgency: false,
      now: CHOSEN_AT,
    });

    for (const list of LISTS) {
      expect(keysIn(list)).toEqual(
        [
          `copperline maps|${keyOf(list)}`,
          `harborlight|${keyOf(list)}`,
        ].toSorted(),
      );
      expect(countIn(list)).toBe(2);
    }
  });
});

function keyOf(list: List): string {
  return { new: "match", unverified: "unread", low: "low" }[list];
}
