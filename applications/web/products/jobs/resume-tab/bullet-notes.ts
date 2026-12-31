// What a bullet's card and dots say, from the resume's rows. No database.
import { quotesOf } from "@job-finder/database/deep-read-queries";
import type {
  BuiltResume,
  BuiltResumeAsk,
  BuiltResumeBullet,
  ResumeLine,
  Tweak,
} from "@job-finder/database/resume-queries";
import type { StrengthDotProps } from "@job-finder/design-system/strength-dot";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";
import {
  hasNumber,
  isRecentYear,
} from "@job-finder/resume-building/bullet-line";
import { compareAsks } from "@job-finder/resume-building/bullet-wording";
import { LABEL_ROWS } from "../posting-asks/asks-state.ts";
import { type BulletTags, missedWordsOf } from "./resume-gaps.ts";

const FILLER_REASON = "Here so that this job has three bullets.";
const LONE_FILLER_REASON = "Here so that this job has a bullet.";
const BETTER_FIT_LINE = "This one was the better fit for the rest of the job.";
const LABEL_WORDS = new Map(LABEL_ROWS);

export type AskNote = StrengthDotProps & {
  readonly askId: number;
  // The tag's words.
  readonly name: string;
  readonly label: string;
  readonly verdict: string;
  // The posting's own lines behind the ask.
  readonly lines: readonly string[];
};

export type BulletNotes = {
  readonly reason: string | undefined;
  // Each ask the bullet proves or comes close to, the heaviest first.
  readonly asks: readonly AskNote[];
  // The dots in words. Empty with none.
  readonly spokenText: string;
  readonly pickedOver:
    { readonly words: string; readonly why: string } | undefined;
  readonly changes: readonly string[];
};

export type NotesSources = {
  readonly built: BuiltResume;
  // The year of each bullet, by its id in the bank file.
  readonly years: ReadonlyMap<string, number>;
  // The posting's text, where the asks' lines are looked for.
  readonly description: string;
  // Of the copy of the bank it was built from.
  readonly tags: BulletTags;
};

// "React, Design systems and Testing".
export function listedNames(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${last}`
    : last;
}

// What it proves, then what it comes close to, each in the order given.
function spokenTextOf(asks: readonly AskNote[]): string {
  const parts = (
    [
      ["proves", "strong"],
      ["comes close to", "pale"],
    ] as const
  ).flatMap(([verb, strength]) => {
    const names = asks
      .filter((ask) => ask.strength === strength)
      .map(({ name }) => name);
    return names.length === 0 ? [] : [`${verb} ${listedNames(names)}`];
  });
  const text = parts.join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function askNotesOf(
  rows: readonly BuiltResumeBullet[],
  { built, description }: NotesSources,
): AskNote[] {
  return built.asks.toSorted(compareAsks).flatMap((ask): AskNote[] => {
    const row = rows.find(({ ask_id: askId }) => askId === ask.ask_id);
    if (row === undefined) {
      return [];
    }
    const isProof = row.match === "full";
    return [
      {
        askId: ask.ask_id,
        name: shownNameOf(ask),
        kind: ask.kind === "technology" ? "technology" : "skill",
        strength: isProof ? "strong" : "pale",
        label: LABEL_WORDS.get(ask.label) ?? "",
        verdict: isProof ? "Proves it" : "Comes close",
        lines: postingLinesOf(quotesOf(ask), description),
      },
    ];
  });
}

function tweaksOf(row: BuiltResumeBullet): Tweak[] {
  return JSON.parse(row.tweaks) as Tweak[];
}

type Compared = {
  // The line's own row, and the row of the bullet left off.
  readonly own: BuiltResumeBullet;
  readonly other: BuiltResumeBullet;
  readonly ask: BuiltResumeAsk;
  // The line's words on the page.
  readonly text: string;
};

// The first that holds.
function whyItLost(
  { own, other, ask, text }: Compared,
  { built, years, tags }: NotesSources,
): string {
  if (other.match === "soft" && own.match === "full") {
    return `It only comes close to ${shownNameOf(ask)}.`;
  }
  const builtYear = new Date(built.finished_at).getUTCFullYear();
  const isRecent = (row: BuiltResumeBullet) =>
    isRecentYear(years.get(row.bullet_key) ?? builtYear, builtYear);
  if (!isRecent(other) && isRecent(own)) {
    return `It is from ${String(years.get(other.bullet_key))}.`;
  }
  const otherWords = missedWordsOf(other, built, tags);
  // As the picker read them.
  const spellings = built.content.swappedSpellings ?? [];
  return !hasNumber(otherWords, spellings) && hasNumber(text, spellings)
    ? "It has no number in it."
    : BETTER_FIT_LINE;
}

// The best bullet left off the page for the line's own ask, when it at least
// comes close.
function pickedOverOf(
  own: BuiltResumeBullet,
  text: string,
  sources: NotesSources,
): BulletNotes["pickedOver"] {
  const { bullets, asks } = sources.built;
  const ask = asks.find(({ ask_id: askId }) => askId === own.ask_id);
  const other = bullets.find(
    (row) =>
      row.placement === "missed" &&
      row.ask_id === own.ask_id &&
      row.match !== "touches",
  );
  if (ask === undefined || other === undefined) {
    return undefined;
  }
  return {
    words: missedWordsOf(other, sources.built, sources.tags),
    why: whyItLost({ own, other, ask, text }, sources),
  };
}

// The words of a bracket, or of each side of a choice.
function sidesOf(bracket: string): string[] {
  return bracket
    .slice(1, -1)
    .split("|")
    .map((side) => side.trim());
}

function changeOf({ kind, before, after, cause }: Tweak): string[] {
  if (kind === "swap") {
    return [`Wrote ${after} for ${before}, as the posting does.`];
  }
  if (kind === "choice_picked") {
    const others = sidesOf(before).filter((side) => side !== after);
    return [`Picked ${after} over ${listedNames(others)}.`];
  }
  if (kind === "bracket_kept") {
    return [`Kept "${after}".`];
  }
  const [words] = sidesOf(before);
  return cause === "repeated"
    ? [`Left out "${words}", which the line above says.`]
    : [`Left out "${words}", which the posting does not ask for.`];
}

// Why a line with no ask is on the page: to make up its job's three, or to be
// the only bullet of it.
function fillerReasonOf(
  bankBulletId: number,
  { jobs, projects }: BuiltResume["content"],
): string {
  const isAlone = [...jobs, ...projects].some(
    ({ lines }) => lines.length === 1 && lines[0].bankBulletId === bankBulletId,
  );
  return isAlone ? LONE_FILLER_REASON : FILLER_REASON;
}

// The line's rows stand with the one of its own ask first. Undefined for a line
// with no row.
export function bulletNotesOf(
  { bankBulletId, text }: ResumeLine,
  sources: NotesSources,
): BulletNotes | undefined {
  const rows = sources.built.bullets.filter(
    (row) => row.placement === "page" && row.bank_bullet_id === bankBulletId,
  );
  const own = rows.at(0);
  if (own === undefined) {
    return undefined;
  }
  const asks = askNotesOf(rows, sources);
  return {
    reason:
      own.ask_id === null
        ? fillerReasonOf(bankBulletId, sources.built.content)
        : (own.reason ?? undefined),
    asks,
    spokenText: spokenTextOf(asks),
    pickedOver:
      own.ask_id === null ? undefined : pickedOverOf(own, text, sources),
    changes: tweaksOf(own).flatMap(changeOf),
  };
}
