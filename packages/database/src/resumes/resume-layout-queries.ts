import type { Database } from "../database-connection.ts";

// How the PDF set a resume's text. A number is the share of its
// full size a one-line part was drawn at, and is left out at full size.
export type EntryLayout = {
  readonly role?: number;
  readonly company?: number;
  // The lines of the description, where the entry has one.
  readonly description?: readonly string[];
  // The lines of each bullet, in the entry's order.
  readonly bullets: readonly (readonly string[])[];
};

export type SectionLayout =
  | {
      readonly kind: "paragraphs";
      // The lines of each paragraph.
      readonly paragraphs: readonly (readonly string[])[];
      // The lines of each result line. Absent with none.
      readonly bullets?: readonly (readonly string[])[];
    }
  | { readonly kind: "entries"; readonly entries: readonly EntryLayout[] }
  // A skills or a roles section: the lines of each row's names. The first
  // line stands after the row's label.
  | { readonly kind: "rows"; readonly rows: readonly (readonly string[])[] };

// The must-have asks the top third of the first page holds, and those the page
// proves below it, each a list of ask ids, the heaviest first.
export type TopThird = {
  readonly held: readonly number[];
  readonly lower: readonly number[];
};

export type ResumeLayout = {
  readonly name?: number;
  readonly title?: number;
  readonly contact?: number;
  // One for each section of the sheet, in the sheet's order.
  readonly sections: readonly SectionLayout[];
  // Absent from a layout stored before it was measured.
  readonly topThird?: TopThird;
};

type ResumeLayoutRow = {
  readonly resume_id: number;
  // JSON of a ResumeLayout.
  readonly layout: string;
};

export function insertResumeLayout(
  database: Database,
  resumeId: number,
  layout: ResumeLayout,
): void {
  database
    .prepare("INSERT INTO resume_layout (resume_id, layout) VALUES (?, ?)")
    .run(resumeId, JSON.stringify(layout));
}

// Undefined for a resume with no PDF, and for one built before lines were kept.
export function findResumeLayout(
  database: Database,
  resumeId: number,
): ResumeLayout | undefined {
  const row = database
    .prepare("SELECT layout FROM resume_layout WHERE resume_id = ?")
    .get(resumeId) as Pick<ResumeLayoutRow, "layout"> | undefined;
  return row === undefined
    ? undefined
    : (JSON.parse(row.layout) as ResumeLayout);
}
