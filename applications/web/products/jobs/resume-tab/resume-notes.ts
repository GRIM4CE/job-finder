// Whether a resume's notes are on, and all they add to its sheet. No database.
import type { TopThird } from "@job-finder/database/resume-layout-queries";
import type { BuiltResume } from "@job-finder/database/resume-queries";
import type { TopGapRow } from "@job-finder/database/top-gap-queries";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import {
  sheetOf,
  SUMMARY_HEADING,
} from "@job-finder/resume-building/resume-sheet";
import { listedSkillsOf } from "@job-finder/resume-building/skill-names";
import { type BulletNotes, bulletNotesOf } from "./bullet-notes.ts";
import { namedSkillsOf, type Piece } from "./named-skills.ts";
import { tagsByBulletOf } from "./resume-gaps.ts";
import { skillsLineOf, topThirdLineOf } from "./section-notes.ts";
import { topGapLinesOf } from "./top-gap-lines.ts";

export type NotedLine = BulletNotes & { readonly pieces: readonly Piece[] };

export type ResumeNotes = {
  // The resume that a note written on one of its lines is saved on.
  readonly resumeId: number;
  // By the id of the line's wording.
  readonly lines: Readonly<Record<number, NotedLine>>;
  readonly summary: {
    readonly pieces: readonly Piece[];
    // The words of the app's note under it.
    readonly line: string | undefined;
    // The note's list of what the top lacks.
    readonly gapLines: readonly string[];
  };
  readonly skillsLine: string | undefined;
};

// Undefined where there are no notes to show: with no built resume, or one with
// no grade, whatever the address says.
export function notesStateOf(
  notes: string | string[] | undefined,
  built: Pick<BuiltResume, "grade"> | undefined,
): "on" | "off" | undefined {
  if (built === undefined || built.grade === null) {
    return undefined;
  }
  return notes === "on" ? "on" : "off";
}

type NotesInput = {
  readonly built: BuiltResume;
  // The copy of the bank the resume was built from.
  readonly bank: ResumeBank;
  // The posting's text.
  readonly description: string;
  // The owner's pairs and swaps as they are now, for the highlights.
  readonly rules: TechnologyRules;
  // From the resume's layout, where its PDF was measured.
  readonly topThird?: TopThird;
  // The rows stored with the resume.
  readonly topGaps: readonly TopGapRow[];
};

function pageLinesOf({ content }: BuiltResume) {
  return [...content.jobs, ...content.projects].flatMap((entry) => entry.lines);
}

function notedLinesOf({
  built,
  bank,
  description,
  rules,
}: NotesInput): ResumeNotes["lines"] {
  const tags = tagsByBulletOf(bank);
  const years = new Map(bulletsOf(bank).map(({ id, year }) => [id, year]));
  const keys = new Map(
    built.bullets.map((row) => [row.bank_bullet_id, row.bullet_key]),
  );
  return Object.fromEntries(
    pageLinesOf(built).flatMap((line) => {
      const notes = bulletNotesOf(line, { built, years, description, tags });
      if (notes === undefined) {
        return [];
      }
      const pieces = namedSkillsOf(line.text, {
        asks: built.asks,
        bankNames: tags.get(keys.get(line.bankBulletId) ?? "") ?? [],
        rules,
      });
      return [[line.bankBulletId, { ...notes, pieces }]];
    }),
  );
}

// The app's note stands under the summary, so a sheet with none has none.
function summaryLineOf({ built, topThird }: NotesInput): string | undefined {
  const { sections } = sheetOf(built.content, undefined);
  return sections.some(({ heading }) => heading === SUMMARY_HEADING)
    ? topThirdLineOf(topThird, built.asks)
    : undefined;
}

export function resumeNotesOf(input: NotesInput): ResumeNotes {
  const { built, bank, rules } = input;
  const { summary } = built.content;
  return {
    resumeId: built.id,
    lines: notedLinesOf(input),
    summary: {
      pieces: namedSkillsOf(summary?.text ?? "", {
        asks: built.asks,
        bankNames: listedSkillsOf(bank),
        rules,
      }),
      line: summaryLineOf(input),
      gapLines: topGapLinesOf(input.topGaps, summary?.top, pageLinesOf(built)),
    },
    skillsLine: skillsLineOf(built.asks),
  };
}
