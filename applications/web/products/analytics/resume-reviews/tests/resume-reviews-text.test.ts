import type {
  FeedbackEntry,
  FeedbackLine,
} from "@job-finder/database/resume-feedback-queries";
import type { ReviewKind } from "@job-finder/database/review-finding-queries";
import { describe, expect, test } from "vitest";
import {
  archivedBatchWordsOf,
  documentDayText,
  resumeReviewsWordsOf,
} from "../resume-reviews-text";

const DAY = "2026-12-26";

let lastId = 0;

type Job = readonly [title: string, company: string];

const FAIRHAVEN: Job = ["Game Tools Engineer", "Fairhaven Games"];
const ORCHARD: Job = ["Frontend Engineer", "Orchard Labs"];
const GLADEWATER: Job = ["Platform Engineer", "Gladewater Systems"];

function commentOf(
  kind: ReviewKind,
  note: string,
  [title, company]: Job,
): FeedbackLine {
  lastId += 1;
  return { id: lastId, from: "review", kind, note, title, company };
}

function noteOf(note: string, [title, company]: Job): FeedbackLine {
  lastId += 1;
  return { id: lastId, from: "owner", kind: null, note, title, company };
}

const BULLET: FeedbackEntry = {
  seenAgainAt: null,
  subject: "bullet",
  words:
    "Created the design system four product teams build on, with React components.",
  resumeCount: 3,
  lines: [
    commentOf(
      "weak_fit",
      "The first bullet says little about what this posting asks for.",
      FAIRHAVEN,
    ),
    commentOf(
      "weak_fit",
      "It says little about the product this job builds.",
      ORCHARD,
    ),
    commentOf(
      "awkward_wording",
      "The result reads as an afterthought.",
      GLADEWATER,
    ),
  ],
};
const KEYWORD: FeedbackEntry = {
  seenAgainAt: null,
  subject: "keyword",
  words: "GraphQL",
  resumeCount: 2,
  lines: [
    commentOf(
      "missing_keyword",
      "The posting asks for it, and the skills leave it out.",
      ORCHARD,
    ),
    commentOf(
      "missing_keyword",
      "The posting lists it among its tools, and no bullet does.",
      GLADEWATER,
    ),
  ],
};
const WHOLE_RESUME: FeedbackEntry = {
  seenAgainAt: null,
  subject: "resume",
  words: "",
  resumeCount: 2,
  lines: [
    noteOf("Skills lists Mentoring under technical skills.", ORCHARD),
    noteOf(
      "Two bullets for four years at Keystone Realty looks light.",
      GLADEWATER,
    ),
  ],
};
// The list in the issue's text, in no order.
const FEEDBACK: readonly FeedbackEntry[] = [WHOLE_RESUME, KEYWORD, BULLET];

const COPIED = `Feedback on built resumes from Job Finder, as of 2026-12-26.
It mixes two kinds. The wording of a bullet or a summary is fixed in the resume bank. Which lines were picked, and their order, is fixed in the app. Act only on your kind.

Created the design system four product teams build on, with React components. (3 resumes)
- Review, weak fit: The first bullet says little about what this posting asks for. (Game Tools Engineer, Fairhaven Games)
- Review, weak fit: It says little about the product this job builds. (Frontend Engineer, Orchard Labs)
- Review, awkward wording: The result reads as an afterthought. (Platform Engineer, Gladewater Systems)

GraphQL (2 resumes)
- Review, missing keyword: The posting asks for it, and the skills leave it out. (Frontend Engineer, Orchard Labs)
- Review, missing keyword: The posting lists it among its tools, and no bullet does. (Platform Engineer, Gladewater Systems)

Whole resume (2 resumes)
- You: Skills lists Mentoring under technical skills. (Frontend Engineer, Orchard Labs)
- You: Two bullets for four years at Keystone Realty looks light. (Platform Engineer, Gladewater Systems)`;

function listOf(feedback: readonly FeedbackEntry[]) {
  const words = resumeReviewsWordsOf(feedback, DAY, "UTC");
  if (words.kind !== "list") {
    throw new Error("Nothing is listed.");
  }
  return words;
}

function entryOf(
  subject: FeedbackEntry["subject"],
  words: string,
  resumeCount: number,
): FeedbackEntry {
  return {
    subject,
    words,
    resumeCount,
    lines: [noteOf("A line.", ORCHARD)],
    seenAgainAt: null,
  };
}

const orderOf = (feedback: readonly FeedbackEntry[]) =>
  listOf(feedback).entries.map(({ words }) => words);

describe("resumeReviewsWordsOf", () => {
  test("says there is nothing to go through, and gives Copy nothing to show for", () => {
    expect(resumeReviewsWordsOf([], DAY, "UTC")).toEqual({
      kind: "nothing",
      text: "Nothing new to go through.",
    });
  });

  test.each([
    [1, "1 resume"],
    [2, "2 resumes"],
  ])("counts %i as %j", (resumeCount, countText) => {
    const entry = entryOf("resume", "", resumeCount);

    expect(listOf([entry]).entries[0].countText).toBe(countText);
  });

  test("writes a comment's line with its kind, and a note's as the owner's", () => {
    const { entries } = listOf(FEEDBACK);

    expect(entries.map(({ words, lines }) => [words, lines[0].text])).toEqual([
      [
        BULLET.words,
        "Review, weak fit: The first bullet says little about what this posting asks for.",
      ],
      [
        "GraphQL",
        "Review, missing keyword: The posting asks for it, and the skills leave it out.",
      ],
      ["Whole resume", "You: Skills lists Mentoring under technical skills."],
    ]);
    expect(
      entries[0].lines.map(({ text, company }) => [text, company]),
    ).toEqual([
      [
        "Review, weak fit: The first bullet says little about what this posting asks for.",
        "Fairhaven Games",
      ],
      [
        "Review, weak fit: It says little about the product this job builds.",
        "Orchard Labs",
      ],
      [
        "Review, awkward wording: The result reads as an afterthought.",
        "Gladewater Systems",
      ],
    ]);
    expect(entries[2].lines.map(({ company }) => company)).toEqual([
      "Orchard Labs",
      "Gladewater Systems",
    ]);
  });

  test("puts the most resumes first, then goes by the words", () => {
    const feedback = [
      entryOf("bullet", "Mapped the trails.", 2),
      entryOf("bullet", "Zoomed the editor.", 4),
      entryOf("keyword", "Apollo", 2),
    ];

    expect(orderOf(feedback)).toEqual([
      "Zoomed the editor.",
      "Apollo",
      "Mapped the trails.",
    ]);
  });

  test("orders Whole resume by those two words", () => {
    const feedback = [
      entryOf("bullet", "Zoomed the editor.", 2),
      entryOf("resume", "", 2),
      entryOf("keyword", "Apollo", 2),
    ];

    expect(orderOf(feedback)).toEqual([
      "Apollo",
      "Whole resume",
      "Zoomed the editor.",
    ]);
  });

  test("names the notes on summaries Summary, and orders them by that word", () => {
    const feedback = [
      entryOf("resume", "", 2),
      entryOf("bullet", "Zoomed the editor.", 2),
      entryOf("summary", "", 2),
      entryOf("keyword", "Apollo", 2),
      entryOf("bullet", "Traced the trails.", 2),
    ];

    expect(orderOf(feedback)).toEqual([
      "Apollo",
      "Summary",
      "Traced the trails.",
      "Whole resume",
      "Zoomed the editor.",
    ]);
  });

  test("keys a comment and a note of the same id apart", () => {
    const comment = { ...commentOf("repetition", "Twice.", ORCHARD), id: 7 };
    const note = { ...noteOf("Twice.", ORCHARD), id: 7 };
    const { entries } = listOf([{ ...BULLET, lines: [comment, note] }]);

    expect(entries[0].lines.map(({ key }) => key)).toEqual([
      "review 7",
      "owner 7",
    ]);
  });

  test("copies what the card shows, with the day and each job", () => {
    expect(listOf(FEEDBACK).copyText).toBe(COPIED);
  });

  test.each(["\n", "\r\n", "\r"])(
    "makes the line break %j in a comment or a note one space",
    (lineBreak) => {
      const lines = [
        commentOf("repetition", `Said${lineBreak}twice.`, ORCHARD),
        noteOf(`Cut${lineBreak}this.`, GLADEWATER),
      ];
      const { copyText } = listOf([{ ...BULLET, lines }]);

      expect(copyText).toContain(
        "- Review, repetition: Said twice. (Frontend Engineer, Orchard Labs)\n" +
          "- You: Cut this. (Platform Engineer, Gladewater Systems)",
      );
    },
  );
});

const ARCHIVED_AT = "2026-12-20T12:00:00.000Z";
const SEEN_AGAIN = "Seen again since it was archived Dec 20.";

describe("an entry seen again", () => {
  const feedback = [{ ...KEYWORD, seenAgainAt: ARCHIVED_AT }, WHOLE_RESUME];

  test("says so under its words, and no other entry does", () => {
    expect(
      listOf(feedback).entries.map(({ seenAgainText }) => seenAgainText),
    ).toEqual([SEEN_AGAIN, undefined]);
  });

  test("copies the sentence on a line of its own, under the entry's first", () => {
    expect(listOf(feedback).copyText).toContain(
      `GraphQL (2 resumes)\n${SEEN_AGAIN}\n- Review, missing keyword:`,
    );
    expect(listOf(feedback).copyText).toContain(
      "Whole resume (2 resumes)\n- You:",
    );
  });
});

describe("archivedBatchWordsOf", () => {
  const batch = { id: 1, created_at: ARCHIVED_AT, entries: FEEDBACK };

  test("heads the batch with its day", () => {
    expect(archivedBatchWordsOf(batch, "UTC").heading).toBe("Archived Dec 20");
  });

  test("draws the batch's entries as the list draws them", () => {
    expect(archivedBatchWordsOf(batch, "UTC").entries).toEqual(
      listOf(FEEDBACK).entries,
    );
  });

  test("copies the list's document, with the batch's day in its first line", () => {
    expect(archivedBatchWordsOf(batch, "UTC").copyText).toBe(
      COPIED.replace("as of 2026-12-26.", "archived 2026-12-20."),
    );
  });
});

describe("documentDayText", () => {
  test("writes the day as year, month and day, each of two digits", () => {
    expect(documentDayText(new Date("2026-01-05T12:00:00Z"), "UTC")).toBe(
      "2026-01-05",
    );
  });
});
