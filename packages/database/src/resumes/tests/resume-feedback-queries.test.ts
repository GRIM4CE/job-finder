import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { setStatus } from "../../jobs/tests/saved-job-state.ts";
import { listResumeFeedback } from "../resume-feedback-queries.ts";
import { finishResume } from "../resume-queries.ts";
import { addBank } from "./resume-state.ts";
import {
  onBullet,
  onKeyword,
  onSummary,
  writersOf,
} from "./reviewed-resumes.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
});

afterEach(() => {
  database.close();
});

const {
  addJob,
  lineOf,
  startBuild,
  addReviewed,
  addNote,
  addBulletNote,
  addSummaryNote,
} = writersOf(() => database);

// In no promised order.
const listed = () =>
  listResumeFeedback(database).map(({ words, resumeCount }) => [
    words,
    resumeCount,
  ]);

const wholeResume = () =>
  listResumeFeedback(database).find(({ subject }) => subject === "resume");

describe("listResumeFeedback, the resumes that count", () => {
  test("leaves out the comments of a job's older build", () => {
    const rebuilt = addJob("Pinecrest Software");
    addReviewed(rebuilt, [onKeyword("Kubernetes", "In the older build.")]);
    addReviewed(rebuilt, []);
    addReviewed(addJob("Fieldnote"), [onKeyword("Kubernetes", "Once.")]);

    expect(listResumeFeedback(database)).toEqual([]);
  });

  test("counts a job's newest built resume when a later build failed", () => {
    const failedSince = addJob("Pinecrest Software");
    addReviewed(failedSince, [onKeyword("Terraform", "Before the failure.")]);
    finishResume(database, startBuild(failedSince), {
      state: "failed",
      lastError: "It broke.",
    });
    addReviewed(addJob("Fieldnote"), [onKeyword("Terraform", "Once.")]);

    expect(listed()).toEqual([["Terraform", 2]]);
  });

  // Only a done review is given comments, so the state is set by hand here.
  test.each(["waiting", "failed", "over_budget", null])(
    "leaves out a resume whose review is %s, and the build before it",
    (state) => {
      const job = addJob("Pinecrest Software");
      addReviewed(job, [onKeyword("Webpack", "In the older build.")]);
      const newest = addReviewed(job, [onKeyword("Webpack", "Not done.")]);
      database
        .prepare("UPDATE resume SET review_state = ? WHERE id = ?")
        .run(state, newest);
      addReviewed(addJob("Fieldnote"), [onKeyword("Webpack", "Once.")]);

      expect(listResumeFeedback(database)).toEqual([]);
    },
  );

  test("leaves out a dismissed job", () => {
    const dismissed = addJob("Pinecrest Software");
    addReviewed(dismissed, [onKeyword("Playwright", "Dismissed since.")]);
    setStatus(database, dismissed.id, "dismissed");
    addReviewed(addJob("Fieldnote"), [onKeyword("Playwright", "Once.")]);

    expect(listResumeFeedback(database)).toEqual([]);
  });

  test("leaves out what only one resume is flagged for, even twice", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    addReviewed(
      addJob("Pinecrest Software"),
      [
        onBullet(line, "First."),
        onBullet(line, "Second."),
        onKeyword("Kafka", "First."),
        onKeyword("Kafka", "Second."),
      ],
      { lines: [line] },
    );
    addReviewed(addJob("Fieldnote"), []);

    expect(listResumeFeedback(database)).toEqual([]);
  });

  test("leaves out the comments about the summary", () => {
    addReviewed(addJob("Pinecrest Software"), [onSummary("Too long.")]);
    addReviewed(addJob("Fieldnote"), [onSummary("Too vague.")]);

    expect(listResumeFeedback(database)).toEqual([]);
  });
});

describe("listResumeFeedback, what is one thing", () => {
  test("takes two wordings of one bank bullet as one, as the newest resume prints it", () => {
    const older = lineOf(
      "lumen-feed",
      "Built a feed in React.",
      "Built a feed [in React].",
    );
    const newer = lineOf(
      "lumen-feed",
      "Built a video feed.",
      "Built a video feed [in React].",
    );
    addReviewed(addJob("Pinecrest Software"), [onBullet(older, "Vague.")], {
      lines: [older],
    });
    addReviewed(addJob("Fieldnote"), [onBullet(newer, "Short.")], {
      lines: [newer],
    });

    expect(older.bankBulletId).not.toBe(newer.bankBulletId);
    expect(listed()).toEqual([["Built a video feed.", 2]]);
  });

  test.each([
    ["letter case", "graphql", "GraphQL"],
    ["outer spaces", "  GraphQL ", "GraphQL"],
  ])(
    "takes two keywords that differ in %s as one, as the newest has it",
    (_difference, older, newer) => {
      addReviewed(addJob("Pinecrest Software"), [onKeyword(older, "Once.")]);
      addReviewed(addJob("Fieldnote"), [onKeyword(newer, "Again.")]);

      expect(listed()).toEqual([[newer, 2]]);
    },
  );
});

describe("listResumeFeedback, the order", () => {
  test("lists each thing once, with the number of its resumes", () => {
    const widest = lineOf("lumen-zoom", "Zoomed the editor.");
    const tied = lineOf("trail-map", "Mapped the trails.");
    const printed = { lines: [widest], projectLines: [tied] };
    addReviewed(
      addJob("Pinecrest Software"),
      [onBullet(widest, "One.")],
      printed,
    );
    addReviewed(
      addJob("Fieldnote"),
      [onBullet(widest, "Two."), onKeyword("Apollo", "Two.")],
      printed,
    );
    addReviewed(
      addJob("Cedar Audio"),
      [
        onBullet(tied, "Three."),
        onBullet(widest, "Three."),
        onKeyword("Apollo", "Three."),
      ],
      printed,
    );
    addReviewed(addJob("Larkspur Health"), [onBullet(tied, "Four.")], printed);
    addReviewed(addJob("Northwind Labs"), [onBullet(widest, "Five.")], printed);

    expect(listed()).toHaveLength(3);
    expect(listed()).toEqual(
      expect.arrayContaining([
        ["Zoomed the editor.", 4],
        ["Apollo", 2],
        ["Mapped the trails.", 2],
      ]),
    );
  });

  test("gives a thing's comments by the newest resume first, then in the card's order", () => {
    addReviewed(addJob("Pinecrest Software"), [
      onKeyword("GraphQL", "Of the older resume."),
    ]);
    const newest = addReviewed(addJob("Fieldnote"), [
      onKeyword("GraphQL", "Second on the card."),
      onKeyword("GraphQL", "First on the card."),
    ]);
    // The places are swapped, so that the order stored is not the card's.
    database
      .prepare(
        "UPDATE review_finding SET position = 3 - position WHERE resume_id = ?",
      )
      .run(newest);

    const [thing] = listResumeFeedback(database);

    expect(thing.subject).toBe("keyword");
    expect(thing.resumeCount).toBe(2);
    expect(thing.lines).toMatchObject([
      {
        from: "review",
        kind: "missing_keyword",
        note: "First on the card.",
        title: "Title Fieldnote",
        company: "Fieldnote",
      },
      {
        note: "Second on the card.",
        title: "Title Fieldnote",
        company: "Fieldnote",
      },
      {
        note: "Of the older resume.",
        title: "Title Pinecrest Software",
        company: "Pinecrest Software",
      },
    ]);
  });
});

describe("listResumeFeedback, the owner's notes", () => {
  test("has no entry for the whole resume with no note", () => {
    addReviewed(addJob("Pinecrest Software"), [onKeyword("Kafka", "Once.")]);
    addReviewed(addJob("Fieldnote"), [onKeyword("Kafka", "Again.")]);

    expect(listResumeFeedback(database)).toHaveLength(1);
    expect(wholeResume()).toBeUndefined();
  });

  test("lists one note from its first resume, with its job's title and company", () => {
    addNote(addReviewed(addJob("Fieldnote"), []), "Looks light.");

    expect(listResumeFeedback(database)).toEqual([
      {
        subject: "resume",
        words: "",
        resumeCount: 1,
        lines: [
          {
            id: 1,
            from: "owner",
            kind: null,
            note: "Looks light.",
            title: "Title Fieldnote",
            company: "Fieldnote",
          },
        ],
        seenAgainAt: null,
      },
    ]);
  });

  test("counts a note on an older build and one on a dismissed job", () => {
    const rebuilt = addJob("Pinecrest Software");
    addNote(addReviewed(rebuilt, []), "On the older build.");
    addReviewed(rebuilt, []);
    const dismissed = addJob("Fieldnote");
    addNote(addReviewed(dismissed, []), "On a dismissed job.");
    setStatus(database, dismissed.id, "dismissed");

    expect(wholeResume()?.lines.map(({ note }) => note)).toEqual([
      "On a dismissed job.",
      "On the older build.",
    ]);
    expect(wholeResume()?.resumeCount).toBe(2);
  });

  test("puts the newest resume first and then the oldest note, and counts resumes", () => {
    const older = addReviewed(addJob("Pinecrest Software"), []);
    const newer = addReviewed(addJob("Fieldnote"), []);
    addNote(newer, "Newer, written first.");
    addNote(older, "Older, written second.");
    addNote(newer, "Newer, written third.");

    expect(wholeResume()?.lines.map(({ note }) => note)).toEqual([
      "Newer, written first.",
      "Newer, written third.",
      "Older, written second.",
    ]);
    expect(wholeResume()?.resumeCount).toBe(2);
  });
});

// Each entry with its lines' words, in no promised order.
const entries = () =>
  listResumeFeedback(database).map(
    ({ subject, words, resumeCount, lines }) => ({
      subject,
      words,
      resumeCount,
      lines: lines.map(({ from, note }) => `${from}: ${note}`),
    }),
  );

describe("listResumeFeedback, the notes on a bullet", () => {
  test("lists a bullet with one note and no comments, from its one resume", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    const resumeId = addReviewed(addJob("Fieldnote"), [], { lines: [line] });

    addBulletNote(resumeId, line, "Say for whom.");

    expect(entries()).toEqual([
      {
        subject: "bullet",
        words: "Built the map view.",
        resumeCount: 1,
        lines: ["owner: Say for whom."],
      },
    ]);
  });

  test("puts a note in its bullet's entry by the bullet key, in the newest words", () => {
    const older = lineOf("lumen-feed", "Built a feed.", "Built [a] feed.");
    const newer = lineOf("lumen-feed", "Built a video feed.");
    const first = addReviewed(
      addJob("Pinecrest Software"),
      [onBullet(older, "Vague.")],
      { lines: [older] },
    );
    addReviewed(addJob("Larkspur Health"), [onBullet(older, "Short.")], {
      lines: [older],
    });
    const last = addReviewed(addJob("Fieldnote"), [], { lines: [newer] });

    addBulletNote(first, older, "On the older wording.");
    addBulletNote(last, newer, "On the newer wording.");

    expect(older.bankBulletId).not.toBe(newer.bankBulletId);
    expect(entries()).toEqual([
      {
        subject: "bullet",
        words: "Built a video feed.",
        resumeCount: 3,
        lines: [
          "owner: On the newer wording.",
          "review: Short.",
          "review: Vague.",
          "owner: On the older wording.",
        ],
      },
    ]);
  });

  test("shows one resume's comment once a note is on its bullet", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    const reviewed = addReviewed(
      addJob("Pinecrest Software"),
      [onBullet(line, "Vague.")],
      { lines: [line] },
    );
    const other = addReviewed(addJob("Fieldnote"), [], { lines: [line] });
    expect(entries()).toEqual([]);

    addBulletNote(other, line, "Say for whom.");

    expect(entries()).toEqual([
      expect.objectContaining({
        resumeCount: 2,
        lines: ["owner: Say for whom.", "review: Vague."],
      }),
    ]);
    expect(reviewed).toBeLessThan(other);
  });

  test("counts a note on an older build and a dismissed job, but not their comments", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    const rebuilt = addJob("Pinecrest Software");
    const older = addReviewed(rebuilt, [onBullet(line, "Of the old build.")], {
      lines: [line],
    });
    addReviewed(rebuilt, []);
    const dismissed = addJob("Fieldnote");
    const gone = addReviewed(dismissed, [onBullet(line, "Dismissed.")], {
      lines: [line],
    });
    setStatus(database, dismissed.id, "dismissed");

    addBulletNote(older, line, "On the older build.");
    addBulletNote(gone, line, "On a dismissed job.");

    expect(entries()).toEqual([
      expect.objectContaining({
        resumeCount: 2,
        lines: ["owner: On a dismissed job.", "owner: On the older build."],
      }),
    ]);
  });

  test("orders an entry by the newest resume, then its comments and then its notes", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    const older = addReviewed(
      addJob("Pinecrest Software"),
      [onBullet(line, "Older comment.")],
      { lines: [line] },
    );
    const newer = addReviewed(
      addJob("Fieldnote"),
      [onBullet(line, "First comment."), onBullet(line, "Second comment.")],
      { lines: [line] },
    );

    addBulletNote(older, line, "Older note.");
    addBulletNote(newer, line, "First note.");
    addBulletNote(newer, line, "Second note.");

    expect(entries()).toEqual([
      expect.objectContaining({
        resumeCount: 2,
        lines: [
          "review: First comment.",
          "review: Second comment.",
          "owner: First note.",
          "owner: Second note.",
          "review: Older comment.",
          "owner: Older note.",
        ],
      }),
    ]);
  });
});

describe("listResumeFeedback, the notes on a summary", () => {
  test("gives one entry for the notes on every summary, with no review comment", () => {
    const older = addReviewed(addJob("Pinecrest Software"), [
      onSummary("Too long."),
    ]);
    const newer = addReviewed(addJob("Fieldnote"), [onSummary("Too vague.")]);

    addSummaryNote(older, "Older, written first.");
    addSummaryNote(newer, "Newer.");
    addSummaryNote(older, "Older, written second.");

    expect(entries()).toEqual([
      {
        subject: "summary",
        words: "",
        resumeCount: 2,
        lines: [
          "owner: Newer.",
          "owner: Older, written first.",
          "owner: Older, written second.",
        ],
      },
    ]);
  });

  test("keeps a note on a bullet or a summary out of the whole resume's", () => {
    const line = lineOf("lumen-map", "Built the map view.");
    const resumeId = addReviewed(addJob("Fieldnote"), [], { lines: [line] });

    addBulletNote(resumeId, line, "On the bullet.");
    addSummaryNote(resumeId, "On the summary.");
    addNote(resumeId, "On the whole.");

    expect(wholeResume()?.lines.map(({ note }) => note)).toEqual([
      "On the whole.",
    ]);
    expect(listResumeFeedback(database)).toHaveLength(3);
  });
});
