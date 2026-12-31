import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { setStatus } from "../../jobs/tests/saved-job-state.ts";
import { listResumeFeedback } from "../resume-feedback-queries.ts";
import {
  archiveResumeFeedback,
  listReviewArchives,
  restoreReviewArchive,
} from "../review-archive-queries.ts";
import { addBank } from "./resume-state.ts";
import {
  onBullet,
  onKeyword,
  onSummary,
  writersOf,
} from "./reviewed-resumes.ts";

const FIRST_PRESS = new Date("2026-12-12T12:00:00.000Z");
const SECOND_PRESS = new Date("2026-12-20T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
});

afterEach(() => {
  database.close();
});

const { addJob, lineOf, addReviewed, addNote, addBulletNote, addSummaryNote } =
  writersOf(() => database);

// Each entry with its lines' words, in the order of the entries' own.
function shown(entries: ReturnType<typeof listResumeFeedback>) {
  return entries
    .map(({ subject, words, resumeCount, lines }) => ({
      subject,
      words,
      resumeCount,
      lines: lines.map(({ note }) => note),
    }))
    .toSorted((first, second) => first.subject.localeCompare(second.subject));
}

const listed = () => shown(listResumeFeedback(database));

const seenAgain = () =>
  listResumeFeedback(database).map(({ seenAgainAt }) => seenAgainAt);

// The words of the lines, comments and then notes, whose batch is or is not set.
function notesWhere(condition: "IS NULL" | "IS NOT NULL"): unknown[] {
  return ["review_finding", "owner_note"].flatMap((table) =>
    database
      .prepare(
        `SELECT note FROM ${table} WHERE archive_id ${condition} ORDER BY id`,
      )
      .all()
      .map(({ note }) => note),
  );
}

const batchCount = () =>
  database.prepare("SELECT count(*) AS count FROM review_archive").get()?.count;

// A keyword flagged on two resumes. Returns their jobs.
function addRepeatedKeyword() {
  const jobs = [addJob("Pinecrest Software"), addJob("Fieldnote")];
  addReviewed(jobs[0], [onKeyword("Kafka", "First.")]);
  addReviewed(jobs[1], [onKeyword("Kafka", "Second.")]);
  return jobs;
}

describe("archiveResumeFeedback", () => {
  test("sets the batch on the lines of the list's entries and on no others", () => {
    const map = lineOf("lumen-map", "Built the map view.");
    const feed = lineOf("lumen-feed", "Built a video feed.");
    const rebuilt = addJob("Pinecrest Software");
    addReviewed(rebuilt, [onKeyword("Kafka", "Of the older build.")]);
    const newest = addReviewed(
      rebuilt,
      [
        onBullet(map, "Vague."),
        onBullet(feed, "Flagged once."),
        onKeyword("Kafka", "Asked for."),
        onSummary("Too long."),
      ],
      { lines: [map, feed] },
    );
    addReviewed(
      addJob("Fieldnote"),
      [onBullet(map, "Short."), onKeyword("Kafka", "Named twice.")],
      { lines: [map] },
    );
    addNote(newest, "Looks light.");

    archiveResumeFeedback(database, FIRST_PRESS);

    expect(notesWhere("IS NOT NULL")).toEqual([
      "Vague.",
      "Asked for.",
      "Short.",
      "Named twice.",
      "Looks light.",
    ]);
    expect(notesWhere("IS NULL")).toEqual([
      "Of the older build.",
      "Flagged once.",
      "Too long.",
    ]);
    expect(listResumeFeedback(database)).toEqual([]);
    expect(batchCount()).toBe(1);
  });

  test("adds no batch with nothing on the list", () => {
    addReviewed(addJob("Fieldnote"), [onKeyword("Kafka", "Once.")]);

    archiveResumeFeedback(database, FIRST_PRESS);

    expect(batchCount()).toBe(0);
    expect(notesWhere("IS NOT NULL")).toEqual([]);
  });
});

describe("listResumeFeedback, what is seen again", () => {
  test("brings a keyword back with its archived lines on a new comment", () => {
    addRepeatedKeyword();
    archiveResumeFeedback(database, FIRST_PRESS);
    expect(listed()).toEqual([]);

    addReviewed(addJob("Larkspur Health"), [onKeyword("kafka", "Third.")]);

    expect(listed()).toEqual([
      {
        subject: "keyword",
        words: "kafka",
        resumeCount: 3,
        lines: ["Third.", "Second.", "First."],
      },
    ]);
    expect(seenAgain()).toEqual([FIRST_PRESS.toISOString()]);
  });

  test("brings a bullet back with its archived lines on a new note", () => {
    const map = lineOf("lumen-map", "Built the map view.");
    const noted = addReviewed(addJob("Fieldnote"), [], { lines: [map] });
    addBulletNote(noted, map, "Say for whom.");
    archiveResumeFeedback(database, FIRST_PRESS);

    addBulletNote(noted, map, "Still vague.");

    expect(listed()).toEqual([
      {
        subject: "bullet",
        words: "Built the map view.",
        resumeCount: 1,
        lines: ["Say for whom.", "Still vague."],
      },
    ]);
    expect(seenAgain()).toEqual([FIRST_PRESS.toISOString()]);
  });

  test("names the newest batch that holds one of the entry's lines", () => {
    addRepeatedKeyword();
    archiveResumeFeedback(database, FIRST_PRESS);
    addNote(addReviewed(addJob("Cedar Audio"), []), "Looks light.");
    archiveResumeFeedback(database, SECOND_PRESS);
    addReviewed(addJob("Larkspur Health"), [onKeyword("Kafka", "Third.")]);
    // A batch of lines the entry does not have is newer, and is not named.
    expect(seenAgain()).toEqual([FIRST_PRESS.toISOString()]);

    database
      .prepare("UPDATE review_finding SET archive_id = 2 WHERE note = ?")
      .run("Second.");

    expect(seenAgain()).toEqual([SECOND_PRESS.toISOString()]);
  });

  test("brings nothing archived back on a new note on a summary or a whole resume", () => {
    const resumeId = addReviewed(addJob("Fieldnote"), []);
    addSummaryNote(resumeId, "Old on the summary.");
    addNote(resumeId, "Old on the whole.");
    archiveResumeFeedback(database, FIRST_PRESS);

    addSummaryNote(resumeId, "New on the summary.");
    addNote(resumeId, "New on the whole.");

    expect(listed().map(({ lines }) => lines)).toEqual([
      ["New on the whole."],
      ["New on the summary."],
    ]);
    expect(seenAgain()).toEqual([null, null]);
  });

  test("brings back an archived comment of an older build and of a dismissed job", () => {
    const [rebuilt, dismissed] = addRepeatedKeyword();
    archiveResumeFeedback(database, FIRST_PRESS);
    addReviewed(rebuilt, []);
    setStatus(database, dismissed.id, "dismissed");

    addReviewed(addJob("Larkspur Health"), [onKeyword("Kafka", "Third.")]);

    expect(listed()).toEqual([
      expect.objectContaining({
        resumeCount: 3,
        lines: ["Third.", "Second.", "First."],
      }),
    ]);
  });

  test("brings nothing back on a comment that does not count", () => {
    addRepeatedKeyword();
    archiveResumeFeedback(database, FIRST_PRESS);
    const dismissed = addJob("Larkspur Health");
    addReviewed(dismissed, [onKeyword("Kafka", "Third.")]);
    setStatus(database, dismissed.id, "dismissed");

    expect(listResumeFeedback(database)).toEqual([]);
  });
});

describe("the batches", () => {
  test("moves every line of an entry that came back into the new batch", () => {
    addRepeatedKeyword();
    archiveResumeFeedback(database, FIRST_PRESS);
    addReviewed(addJob("Larkspur Health"), [onKeyword("Kafka", "Third.")]);

    archiveResumeFeedback(database, SECOND_PRESS);

    const archives = listReviewArchives(database);
    expect(archives.map(({ created_at }) => created_at)).toEqual([
      SECOND_PRESS.toISOString(),
    ]);
    expect(shown([...archives[0].entries])).toEqual([
      expect.objectContaining({ lines: ["Third.", "Second.", "First."] }),
    ]);
    expect(notesWhere("IS NULL")).toEqual([]);
    expect(listResumeFeedback(database)).toEqual([]);
  });

  test("gives the newest first, each with its own lines, and leaves out one with no line", () => {
    const resumeId = addReviewed(addJob("Cedar Audio"), []);
    addSummaryNote(resumeId, "Removed since.");
    archiveResumeFeedback(database, new Date("2026-12-01T12:00:00.000Z"));
    database.exec("DELETE FROM owner_note");
    addRepeatedKeyword();
    addNote(resumeId, "Older on the whole.");
    archiveResumeFeedback(database, FIRST_PRESS);
    addNote(resumeId, "Newer on the whole.");
    archiveResumeFeedback(database, SECOND_PRESS);

    const archives = listReviewArchives(database);

    expect(
      archives.map(({ created_at, entries }) => [
        created_at,
        shown([...entries]),
      ]),
    ).toEqual([
      [
        SECOND_PRESS.toISOString(),
        [
          {
            subject: "resume",
            words: "",
            resumeCount: 1,
            lines: ["Newer on the whole."],
          },
        ],
      ],
      [
        FIRST_PRESS.toISOString(),
        [
          {
            subject: "keyword",
            words: "Kafka",
            resumeCount: 2,
            lines: ["Second.", "First."],
          },
          {
            subject: "resume",
            words: "",
            resumeCount: 1,
            lines: ["Older on the whole."],
          },
        ],
      ],
    ]);
    expect(
      archives.flatMap(({ entries }) =>
        entries.map(({ seenAgainAt }) => seenAgainAt),
      ),
    ).toEqual([null, null, null]);
  });

  test("puts a batch's lines back on the list and deletes the batch", () => {
    addRepeatedKeyword();
    addNote(addReviewed(addJob("Cedar Audio"), []), "Looks light.");
    archiveResumeFeedback(database, FIRST_PRESS);
    const [{ id }] = listReviewArchives(database);

    restoreReviewArchive(database, id);

    expect(listed().map(({ lines }) => lines)).toEqual([
      ["Second.", "First."],
      ["Looks light."],
    ]);
    expect(seenAgain()).toEqual([null, null]);
    expect(notesWhere("IS NOT NULL")).toEqual([]);
    expect(batchCount()).toBe(0);
    expect(listReviewArchives(database)).toEqual([]);
  });
});
