// What the Gaps card says of a built resume: its grade, and what is missing
// under each label. No database.
import { nearBulletOf } from "@job-finder/database/near-bullet";
import type {
  BuiltResume,
  BuiltResumeAsk,
  BuiltResumeBullet,
  ResumeGrade,
  Tweak,
} from "@job-finder/database/resume-queries";
import type { BadgeTone } from "@job-finder/design-system/badge";
import type { StrengthDotProps } from "@job-finder/design-system/strength-dot";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import { tagsOf } from "@job-finder/resume-building/bullet-line";
import { wordsOf } from "@job-finder/resume-building/bullet-wording";
import { dayText } from "@job-finder/utilities/time-formatting";
import { LABEL_ROWS, STRENGTH_OF_LABEL } from "../posting-asks/asks-state.ts";

const TONE_OF_GRADE: Readonly<Record<ResumeGrade, BadgeTone>> = {
  A: "good",
  B: "middling",
  C: "middling",
  D: "bad",
};

const NOTHING_MISSING_TEXT = "Nothing is missing.";

export type Gap = {
  readonly askId: number;
  readonly name: string;
  // The color of its dot, which a screen reader hears after the name.
  readonly kind: StrengthDotProps["kind"];
  // The line under the name, where there is one.
  readonly note: string | undefined;
};

export type GapGroup = {
  readonly label: string;
  // The shade of its dots: deeper the more the job wants it.
  readonly strength: StrengthDotProps["strength"];
  readonly countText: string;
  readonly gaps: readonly Gap[];
};

export type ResumeGaps =
  | { readonly grade: null; readonly text: string }
  | {
      readonly grade: ResumeGrade;
      readonly tone: BadgeTone;
      readonly gradedText: string;
      // Only the labels with a missing ask.
      readonly groups: readonly GapGroup[];
      // What stands where the groups would be, with none.
      readonly emptyText: string | undefined;
    };

// Each bullet's tags, by its id in the bank file.
export type BulletTags = ReadonlyMap<string, readonly string[]>;

export function tagsByBulletOf(bank: ResumeBank): BulletTags {
  return new Map(bulletsOf(bank).map((bullet) => [bullet.id, tagsOf(bullet)]));
}

// The words a bullet left off would have had on the page. They come from what
// the build stored, so a swap added or removed since changes none of them.
export function missedWordsOf(
  { wording, tweaks, bullet_key: key }: BuiltResumeBullet,
  { content }: Pick<BuiltResume, "content">,
  tags: BulletTags,
): string {
  const stored = JSON.parse(tweaks) as Tweak[];
  return wordsOf(wording, stored, tags.get(key), content.swappedSpellings);
}

// A bullet left off that proves the ask was cut for space (record 0147).
function noteOf(
  ask: BuiltResumeAsk,
  built: BuiltResume,
  tags: BulletTags,
): string | undefined {
  if (ask.coverage === "skills_only") {
    return "Shown in skills only";
  }
  const near = nearBulletOf(ask.ask_id, built);
  if (near === undefined) {
    return undefined;
  }
  if (near.placement === "page") {
    return `Closest: ${near.words}`;
  }
  const lead = near.row.match === "full" ? "Left off for space" : "Closest";
  return `${lead}: ${missedWordsOf(near.row, built, tags)}`;
}

function gapOf(ask: BuiltResumeAsk, built: BuiltResume, tags: BulletTags): Gap {
  return {
    askId: ask.ask_id,
    name: shownNameOf(ask),
    kind: ask.kind === "technology" ? "technology" : "skill",
    note: noteOf(ask, built, tags),
  };
}

// A label with nothing missing has no group.
function groupsOf(built: BuiltResume, tags: BulletTags): GapGroup[] {
  const inReadOrder = built.asks.toSorted(
    (first, second) => first.position - second.position,
  );
  return LABEL_ROWS.flatMap(([wanted, label]) => {
    const missing = inReadOrder.filter(
      (ask) => ask.label === wanted && ask.coverage !== "proven",
    );
    return missing.length === 0
      ? []
      : [
          {
            label,
            strength: STRENGTH_OF_LABEL[wanted],
            countText: `${String(missing.length)} missing`,
            gaps: missing.map((ask) => gapOf(ask, built, tags)),
          },
        ];
  });
}

// A version is written as the file has it, without a last number that is 0.
function bankText(version: string): string {
  return version.replace(/\.0$/, "");
}

export function resumeGapsOf(
  built: BuiltResume,
  now: Date,
  timeZone: string,
  // Of the copy of the bank it was built from.
  tags: BulletTags = new Map(),
): ResumeGaps {
  const { grade } = built;
  if (grade === null) {
    return { grade, text: "Not graded yet." };
  }
  const day = dayText(built.finished_at, now, timeZone);
  const groups = groupsOf(built, tags);
  return {
    grade,
    tone: TONE_OF_GRADE[grade],
    gradedText: `Graded ${day}, on bank ${bankText(built.bankVersion)}.`,
    groups,
    emptyText: groups.length === 0 ? NOTHING_MISSING_TEXT : undefined,
  };
}
