// Whether a resume's notes are on, and all they add to its sheet. No database.
import type { BuiltResume } from "@job-finder/database/resume-queries";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import { listedSkillsOf } from "@job-finder/resume-building/skill-names";
import { type BulletNotes, bulletNotesOf } from "./bullet-notes.ts";
import { namedSkillsOf, type Piece } from "./named-skills.ts";
import { tagsByBulletOf } from "./resume-gaps.ts";
import { openingLineOf, skillsLineOf } from "./section-notes.ts";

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
};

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
  const lines = [...built.content.jobs, ...built.content.projects].flatMap(
    (entry) => entry.lines,
  );
  return Object.fromEntries(
    lines.flatMap((line) => {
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
      line: openingLineOf(summary?.opening),
    },
    skillsLine: skillsLineOf(built.asks),
  };
}
