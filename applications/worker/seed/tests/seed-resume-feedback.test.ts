import type { Database } from "@job-finder/database/database-connection";
import { listResumeFeedback } from "@job-finder/database/resume-feedback-queries";
import { listReviewArchives } from "@job-finder/database/review-archive-queries";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

let database: Database;
let close: () => void;

function rowsOf(sql: string): Record<string, unknown>[] {
  return database.prepare(sql).all();
}

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

describe("the seeded feedback on resumes", () => {
  it("has a bullet and a keyword that are each flagged on two resumes", () => {
    // The notes under each thing on the list. Two of the seed's own under one
    // thing are two resumes flagged for it.
    const notes = listResumeFeedback(database).map(({ lines }) =>
      lines.map(({ note }) => note),
    );

    expect(notes).toContainEqual(
      expect.arrayContaining([
        "The result reads as an afterthought.",
        "It says little about the product this job builds.",
      ]),
    );
    expect(notes).toContainEqual(
      expect.arrayContaining([
        "The posting lists it among its tools, and no bullet does.",
        "The posting asks for it, and the skills leave it out.",
      ]),
    );
  });

  it("has the owner's notes on App quality's list, from two resumes", () => {
    const entry = listResumeFeedback(database).find(
      ({ subject }) => subject === "resume",
    );

    expect(entry?.resumeCount).toBe(2);
  });

  it("has a bullet's entry with comments and two notes, and one for the summary", () => {
    const entries = listResumeFeedback(database).map(({ subject, lines }) => ({
      subject,
      review: lines.filter((line) => line.from === "review"),
      notes: lines.filter((line) => line.from === "owner").map((l) => l.note),
    }));
    const bullet = entries.find(
      ({ subject, notes }) => subject === "bullet" && notes.length > 0,
    );

    expect(bullet?.notes.toSorted()).toEqual([
      "Says little about tools again.",
      "This job is about internal tools. Lead with what the design system did for them.",
    ]);
    expect(bullet?.review.map((line) => line.note)).toEqual(
      expect.arrayContaining([
        "The result reads as an afterthought.",
        "It says little about the product this job builds.",
      ]),
    );
    expect(entries).toContainEqual({
      subject: "summary",
      review: [],
      notes: ["Opens with UI work, and this posting wants platform work."],
    });
  });

  it("has one batch of archived lines and, on the list, one entry seen again", () => {
    const [batch, ...others] = listReviewArchives(database);
    const [{ first }] = rowsOf("SELECT min(created_at) AS first FROM resume");

    expect(others).toEqual([]);
    expect(batch.created_at < String(first)).toBe(true);
    expect(
      batch.entries.map(({ subject, words, resumeCount }) => [
        subject,
        words,
        resumeCount,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["keyword", "Kubernetes", 2],
        ["resume", "", 1],
      ]),
    );
    expect(batch.entries).toHaveLength(2);
    expect(
      listResumeFeedback(database).filter(
        ({ seenAgainAt }) => seenAgainAt !== null,
      ),
    ).toMatchObject([
      {
        subject: "keyword",
        words: "Kubernetes",
        resumeCount: 3,
        seenAgainAt: batch.created_at,
      },
    ]);
  });
});
