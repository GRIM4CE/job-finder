// A model's comments on a built resume, as a careful reader of it and its
// posting would give them. No database.
import {
  askClaude,
  UnusableAnswerError,
} from "@job-finder/anthropic-client/ask-claude";
import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { neutralizeTags } from "@job-finder/anthropic-client/prompt-tags";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import type {
  NewReviewFinding,
  ReviewKind,
  ReviewSubject,
} from "@job-finder/database/review-finding-queries";
import { isFilled, wordsAsWritten } from "@job-finder/utilities/text-checks";
import { isObject } from "@job-finder/utilities/type-checks";
import {
  type ResumeSheet,
  sheetOf,
  type SheetSection,
  SUMMARY_HEADING,
} from "./resume-sheet.ts";
import {
  REVIEW_KINDS,
  REVIEW_PROMPT,
  REVIEW_SCHEMA,
  REVIEW_SUBJECTS,
} from "./review-prompt.ts";

export const RESUME_REVIEW_MODEL = "claude-opus-5-6";
const MAX_TOKENS = 2000;
// The most comments a resume has, and the longest each part is kept.
const MOST_COMMENTS = 6;
const NOTE_LIMIT = 300;
const KEYWORD_LIMIT = 60;

const SUBJECTS_OF_KIND: Readonly<Record<ReviewKind, readonly ReviewSubject[]>> =
  {
    awkward_wording: ["bullet", "summary"],
    weak_fit: ["bullet", "summary"],
    missing_keyword: ["keyword"],
    repetition: ["bullet"],
  };

export type ReviewInput = {
  // The posting's text.
  readonly description: string;
  readonly content: ResumeContent;
};

export type ReviewComment = NewReviewFinding;

type AnswerComment = {
  readonly kind: ReviewKind;
  readonly about: ReviewSubject;
  readonly bullet: number | null;
  readonly keyword: string | null;
  readonly note: string;
};

// A bullet as it is numbered for the model, from 1.
type SentBullet = {
  readonly bankBulletId: number;
  readonly heading: string;
  // Absent for a project, and from a job built before the company line.
  readonly company?: string;
  readonly text: string;
};

// What the answer is checked against.
type Sent = {
  readonly description: string;
  // The paragraph, then each result line.
  readonly summary: readonly string[];
  readonly bullets: readonly SentBullet[];
  readonly skillLines: readonly string[];
  // Each thing the sheet prints but the name and the contact line.
  readonly printed: readonly string[];
};

function textsOf(section: SheetSection): readonly string[] {
  if (section.kind === "paragraphs") {
    return [...section.paragraphs, ...(section.bullets ?? [])];
  }
  if (section.kind === "skills" || section.kind === "roles") {
    return section.lines.map(({ label, names }) =>
      [label, names].filter(isFilled).join(" "),
    );
  }
  return section.entries.flatMap((entry) =>
    [
      entry.heading,
      entry.dates,
      entry.company,
      entry.description,
      ...entry.lines.map((line) => line.text),
    ].filter(isFilled),
  );
}

function skillLinesOf({ sections }: ResumeSheet): readonly string[] {
  return sections.filter(({ kind }) => kind === "skills").flatMap(textsOf);
}

function sentOf({ description, content }: ReviewInput): Sent {
  const sheet = sheetOf(content, undefined);
  const bullets = [...content.jobs, ...content.projects].flatMap(
    ({ heading, company, lines }) =>
      lines.map((line) => ({ ...line, heading, company })),
  );
  return {
    description,
    summary: sheet.sections
      .filter(({ heading }) => heading === SUMMARY_HEADING)
      .flatMap(textsOf),
    bullets,
    skillLines: skillLinesOf(sheet),
    printed: [sheet.title ?? "", ...sheet.sections.flatMap(textsOf)],
  };
}

// A part with no line is left out, its name too.
function partOf(name: string, lines: readonly string[]): string {
  return lines.length === 0 ? "" : [name, ...lines].join("\n");
}

// The posting's words are untrusted input.
function userTextOf({
  description,
  summary,
  bullets,
  skillLines,
}: Sent): string {
  const numbered = bullets.map(({ heading, company, text }, index) => {
    const entry = isFilled(company) ? `${heading} at ${company}` : heading;
    return `${String(index + 1)}. [${entry}] ${text}`;
  });
  return [
    `<posting>\n${neutralizeTags(description, ["posting"])}\n</posting>`,
    partOf("SUMMARY", summary),
    partOf("BULLETS", numbered),
    partOf("SKILLS", skillLines),
  ]
    .filter(isFilled)
    .join("\n\n");
}

function isOneOf(values: readonly string[], value: unknown): boolean {
  return values.some((known) => known === value);
}

function isAnswerComment(value: unknown): value is AnswerComment {
  return (
    isObject(value) &&
    isOneOf(REVIEW_KINDS, value.kind) &&
    isOneOf(REVIEW_SUBJECTS, value.about) &&
    (value.bullet === null || Number.isInteger(value.bullet)) &&
    (value.keyword === null || typeof value.keyword === "string") &&
    typeof value.note === "string"
  );
}

function isAnswer(
  value: unknown,
): value is { readonly comments: readonly AnswerComment[] } {
  return (
    isObject(value) &&
    Array.isArray(value.comments) &&
    value.comments.every(isAnswerComment)
  );
}

type Subject = Pick<ReviewComment, "bankBulletId" | "keyword">;

// The posting's own words, when it holds the keyword and the resume does not.
function keywordSubjectOf(
  keyword: string,
  { description, printed }: Sent,
): Subject | undefined {
  const written = wordsAsWritten(description, keyword);
  if (
    written === undefined ||
    printed.some((part) => wordsAsWritten(part, written) !== undefined)
  ) {
    return undefined;
  }
  const spaced = written.replaceAll(/\s+/g, " ");
  return { bankBulletId: null, keyword: spaced.slice(0, KEYWORD_LIMIT) };
}

// What a comment is stored about. Undefined when its kind cannot be about that,
// or it names nothing that is there.
function subjectOf(comment: AnswerComment, sent: Sent): Subject | undefined {
  if (!SUBJECTS_OF_KIND[comment.kind].includes(comment.about)) {
    return undefined;
  }
  if (comment.about === "keyword") {
    return keywordSubjectOf(comment.keyword ?? "", sent);
  }
  if (comment.about === "summary") {
    return sent.summary.length > 0
      ? { bankBulletId: null, keyword: null }
      : undefined;
  }
  const bullet = sent.bullets[(comment.bullet ?? 0) - 1];
  return bullet && { bankBulletId: bullet.bankBulletId, keyword: null };
}

// None for a comment that is dropped.
function acceptedOf(comment: AnswerComment, sent: Sent): ReviewComment[] {
  const subject = subjectOf(comment, sent);
  const note = comment.note.trim().slice(0, NOTE_LIMIT);
  const { kind, about } = comment;
  return subject === undefined || note === ""
    ? []
    : [{ kind, about, ...subject, note }];
}

// One call for the whole resume. Throws UnusableAnswerError when the answer
// cannot be used.
export async function reviewResume(
  client: ClaudeClient,
  input: ReviewInput,
): Promise<ReviewComment[]> {
  const sent = sentOf(input);
  const answer = await askClaude(client, {
    feature: "resume_review",
    model: RESUME_REVIEW_MODEL,
    effort: "medium",
    maxTokens: MAX_TOKENS,
    system: REVIEW_PROMPT,
    userText: userTextOf(sent),
    schema: REVIEW_SCHEMA,
  });
  if (!isAnswer(answer)) {
    throw new UnusableAnswerError("Claude's answer is not a review.");
  }
  return answer.comments
    .flatMap((comment) => acceptedOf(comment, sent))
    .slice(0, MOST_COMMENTS);
}
