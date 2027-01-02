import { readFileSync } from "node:fs";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { describe, expect, it } from "vitest";
import { countBullets, readResumeBank } from "../resume-bank.ts";
import { readNewestBank } from "../stored-bank.ts";
import { FIRST_PUBLISHED_BANK, REPUBLISHED_BANK } from "./expected-banks.ts";

type Path = readonly (string | number)[];
type Container = Record<string | number, unknown>;

function fixture(name: string): string {
  return readFileSync(
    new URL(`../../fixtures/${name}.json`, import.meta.url),
    "utf8",
  );
}

const FIRST = fixture("first-published-resume");
const REPUBLISHED = fixture("republished-resume");
const UNKNOWN_MAJOR = fixture("unknown-major-version-resume");
const WRONG_SHAPE = { isRead: false, failure: "wrong_shape" };

function bankOf(body: string) {
  const reading = readResumeBank(body);
  if (!reading.isRead) {
    throw new Error(`The file was refused: ${reading.failure}.`);
  }
  return reading.bank;
}

// A file with one field replaced, or removed when the value is undefined.
function changedIn(body: string, path: Path, value: unknown): string {
  const file = JSON.parse(body) as Container;
  let container = file;
  for (const key of path.slice(0, -1)) {
    container = container[key] as Container;
  }
  container[path.at(-1) ?? ""] = value;
  return JSON.stringify(file);
}

function changed(path: Path, value: unknown): string {
  return changedIn(FIRST, path, value);
}

const REQUIRED: readonly Path[] = [
  ["meta"],
  ["meta", "version"],
  ["meta", "lastModified"],
  ["basics"],
  ["basics", "location"],
  ["basics", "location", "city"],
  ["basics", "location", "region"],
  ["basics", "location", "countryCode"],
  ["work"],
  ["work", 0, "id"],
  ["work", 0, "name"],
  ["work", 0, "position"],
  ["work", 0, "startDate"],
  ["work", 0, "x-bullets"],
  ["work", 0, "x-bullets", 0, "id"],
  ["work", 0, "x-bullets", 0, "year"],
  ["work", 0, "x-bullets", 0, "text"],
  ["work", 0, "x-bullets", 0, "technology"],
  ["work", 0, "x-bullets", 0, "skills"],
  ["work", 0, "x-bullets", 0, "canLead"],
  ["projects"],
  ["projects", 0, "name"],
  ["projects", 0, "x-bullets"],
  ["x-summaries"],
  ["x-summaries", 0, "id"],
  ["x-summaries", 0, "kind"],
  ["x-summaries", 0, "text"],
  ["x-summaries", 0, "groups"],
  ["skills"],
  ["skills", 0, "name"],
  ["skills", 0, "keywords"],
  ["education"],
  ["education", 0, "institution"],
  ["education", 0, "area"],
  ["education", 0, "studyType"],
  ["education", 0, "x-location"],
];

describe("readResumeBank", () => {
  it.each([
    ["first", FIRST, FIRST_PUBLISHED_BANK, 6],
    ["republished", REPUBLISHED, REPUBLISHED_BANK, 9],
  ])(
    "reads the whole %s published fixture into the bank",
    (_name, body, expected, bulletCount) => {
      const bank = bankOf(body);

      expect(bank).toEqual(expected);
      expect(countBullets(bank)).toBe(bulletCount);
    },
  );

  it("reads the pieces of a resume's top, and an entry without their parts as before", () => {
    const summaries = bankOf(FIRST).summaries;
    const entry = (id: string) => summaries.find((each) => each.id === id);

    expect(entry("intro")).toMatchObject({ kind: "intro" });
    expect(entry("fit-mentoring")).toMatchObject({
      kind: "fit",
      asks: ["mentoring"],
    });
    expect(entry("proof-map-view")).toMatchObject({
      kind: "proof",
      bulletIds: ["keystone-map-view"],
      requires: ["Vue"],
    });
    expect(entry("opening")).toEqual({
      id: "opening",
      kind: "opening",
      groups: ["frontend"],
      text: "UI engineer who turns rough ideas into shipped screens.",
      isHeadline: true,
    });
  });

  it("reads the asks of a proof line", () => {
    const body = changed(["x-summaries", 0, "asks"], ["accessibility"]);

    expect(bankOf(body).summaries[0].asks).toEqual(["accessibility"]);
  });

  // A copy pulled before the owner's details were read.
  it("takes a file with no name, email, site or profile", () => {
    const bank = bankOf(changed(["basics", "name"], undefined));

    expect(bank.owner).toEqual({});
    expect(bankOf(changed(["basics", "profiles"], [{}])).owner).toEqual({
      name: "Sample Person",
      profiles: [{}],
    });
  });

  it("takes lists that are empty", () => {
    let file = changed(["work", 0, "x-bullets", 0, "technology"], []);
    file = changedIn(file, ["work", 0, "x-bullets", 0, "skills"], []);
    for (const list of ["work", "projects", "skills", "education"]) {
      expect(readResumeBank(changed([list], []))).toMatchObject({
        isRead: true,
      });
    }

    expect(bankOf(file).work[0].bullets[0]).toMatchObject({
      technology: [],
      skills: [],
    });
    expect(bankOf(changed(["x-summaries"], [])).summaries).toEqual([]);
  });

  it("takes a new minor and patch version", () => {
    expect(bankOf(changed(["meta", "version"], "1.9.3")).version).toBe("1.9.3");
  });

  it("reads a job with no end date", () => {
    expect(bankOf(FIRST).work[0].endDate).toBeUndefined();
    expect(
      bankOf(changed(["work", 1, "endDate"], undefined)).work[1].endDate,
    ).toBeUndefined();
  });

  // A copy pulled before jobs had a location.
  it("takes jobs with no location, and reads the one a job has", () => {
    const locationsOf = (body: string) =>
      bankOf(body).work.map(({ location }) => location);

    expect(locationsOf(FIRST)).toEqual([undefined, undefined, undefined]);
    expect(locationsOf(REPUBLISHED)).toEqual([
      "Springfield, IL – Remote",
      "Springfield, IL",
      "Springfield, IL",
    ]);
  });

  it("reads a bullet's pairs, of a job or a project, and an empty list as none", () => {
    const pairsAt = (list: "work" | "projects", pairs: string[]) =>
      bankOf(changed([list, 0, "x-bullets", 0, "notWith"], pairs))[list][0]
        .bullets[0].notWith;

    expect(pairsAt("work", ["one", "other"])).toEqual(["one", "other"]);
    expect(pairsAt("projects", ["one"])).toEqual(["one"]);
    expect(pairsAt("work", [])).toEqual([]);
  });

  // Every copy pulled before bullets named their pairs.
  it("reads a file and a stored copy with no list of pairs as before", () => {
    const database = openTestDatabase();
    addBankVersionIfNewer(database, {
      fileVersion: "1.0.0",
      fileModifiedAt: "2026-11-02",
      pulledAt: "2026-12-21T10:00:00.000Z",
      body: FIRST,
    });

    expect(readNewestBank(database)).toEqual(FIRST_PUBLISHED_BANK);
    expect(bankOf(FIRST).work[0].bullets[0].notWith).toBeUndefined();
    database.close();
  });

  it.each(REQUIRED)("refuses a file without %s %s %s %s %s", (...path) => {
    expect(readResumeBank(changed(path, undefined))).toEqual(WRONG_SHAPE);
  });

  it.each(REQUIRED)(
    "refuses a wrong type at %s %s %s %s %s",
    (...path: Path) => {
      // A number is wrong everywhere but at year, which gets text.
      const wrong = path.at(-1) === "year" ? "2024" : 7;

      expect(readResumeBank(changed(path, wrong))).toEqual(WRONG_SHAPE);
    },
  );

  it.each([
    [["basics", "name"], 7],
    [["basics", "email"], 7],
    [["basics", "url"], 7],
    [["basics", "profiles"], "none"],
    [["basics", "profiles"], [{ url: 7 }]],
    [["work", 0, "endDate"], 7],
    [["work", 0, "x-oneLine"], "yes"],
    [["work", 0, "x-bullets", 0, "year"], 2024.5],
    [["work", 0, "x-bullets", 0, "technology"], [7]],
    [["work", 0, "x-bullets", 0, "skills"], [7]],
    [["work", 0, "x-bullets", 0, "notWith"], "one-bullet"],
    [["work", 0, "x-bullets", 0, "notWith"], [7]],
    [["work", 0, "x-bullets", 0, "notWith"], null],
    [["projects", 0, "x-bullets", 0, "notWith"], {}],
    [["projects", 0, "x-bullets", 0, "year"], "2025"],
    [["x-summaries", 0, "groups"], [7]],
    [["x-summaries", 4, "requires"], [7]],
    [["skills", 0, "keywords"], [7]],
    [["work", 2, "startDate"], 7],
    [["work", 2, "x-bullets"], "none"],
    [["x-summaries", 0, "workId"], 7],
    [["x-summaries", 0, "bulletId"], 7],
    [["x-summaries", 0, "requires"], "React"],
    [["x-summaries", 0, "headline"], "yes"],
    [["x-summaries", 0, "asks"], "mentoring"],
    [["x-summaries", 0, "asks"], [7]],
    [["x-summaries", 0, "bulletIds"], "one-bullet"],
    [["x-summaries", 0, "bulletIds"], [7]],
  ] as const)("refuses %j set to %j", (path, value) => {
    expect(readResumeBank(changed(path, value))).toEqual(WRONG_SHAPE);
  });

  it("holds the republished file with version 2.0.0 as its third fixture", () => {
    expect(JSON.parse(UNKNOWN_MAJOR)).toEqual(
      JSON.parse(changedIn(REPUBLISHED, ["meta", "version"], "2.0.0")),
    );
  });

  it.each([
    ["an HTML page", "<!doctype html><title>Not found</title>"],
    ["an empty body", ""],
  ])("answers not_json for %s", (_name, body) => {
    expect(readResumeBank(body)).toEqual({
      isRead: false,
      failure: "not_json",
    });
  });

  it.each([
    ["version 0.9.0", changed(["meta", "version"], "0.9.0")],
    ["version 2.0.0", UNKNOWN_MAJOR],
    ["version 10.0.0", changed(["meta", "version"], "10.0.0")],
    [
      "a 2.0.0 file with no work",
      changedIn(UNKNOWN_MAJOR, ["work"], undefined),
    ],
  ])("answers unknown_major_version for %s", (_name, body) => {
    expect(readResumeBank(body)).toEqual({
      isRead: false,
      failure: "unknown_major_version",
    });
  });

  it.each([
    ["no version", changed(["meta", "version"], undefined)],
    ['version "1.0"', changed(["meta", "version"], "1.0")],
    ['version "2.0"', changed(["meta", "version"], "2.0")],
    ['version "2.0.0-beta"', changed(["meta", "version"], "2.0.0-beta")],
    ['version "v2.0.0"', changed(["meta", "version"], "v2.0.0")],
    ["a JSON list", "[]"],
    ["JSON null", "null"],
  ])("answers wrong_shape for %s", (_name, body) => {
    expect(readResumeBank(body)).toEqual(WRONG_SHAPE);
  });
});
