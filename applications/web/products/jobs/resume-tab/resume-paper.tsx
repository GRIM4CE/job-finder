import type {
  EntryLayout,
  ResumeLayout,
  SectionLayout,
} from "@job-finder/database/resume-layout-queries";
import type {
  BoldSpan,
  ResumeContent,
  ResumeEntry,
} from "@job-finder/database/resume-queries";
import { MissNote } from "@job-finder/design-system/miss-note";
import { ResumePage, ResumeText } from "@job-finder/design-system/resume-text";
import { NotedBullet, NotedLines, NotedSummary } from "./noted-bullet";
import { RemoveNote } from "./owner-notes";
import { boldedPieces } from "./lined-pieces";
import type { Piece } from "./named-skills";
import { ResultLines } from "./result-lines";
import type { ResumeNotes } from "./resume-notes";
import { SheetHeader } from "./sheet-header";
import { PlainLines, SheetLines } from "./sheet-lines";
import type { Miss, SheetMisses } from "./sheet-misses";
import {
  type ResumeSheet,
  type SheetSection,
  sheetOf,
  type SkillLine,
  SUMMARY_HEADING,
} from "@job-finder/resume-building/resume-sheet";
import styles from "./resume-tab.module.scss";

type Noted = { readonly notes: ResumeNotes | undefined };
// Undefined while the notes are off.
type Missed = { readonly misses: SheetMisses | undefined };

// The boxes under a line, outside its button, so that a press on one opens no
// card. Their words are a model's or the owner's: text only.
function Misses({ misses = [] }: { readonly misses?: readonly Miss[] }) {
  return misses.map(({ key, label, detail, words, noteId }) => (
    <MissNote
      key={key}
      label={label}
      detail={detail}
      action={noteId === undefined ? undefined : <RemoveNote noteId={noteId} />}
    >
      {words}
    </MissNote>
  ));
}

// A bullet, which opens a card while the notes are on. `kept` is its lines in
// the PDF.
function Line({
  line,
  kept,
  notes,
  misses,
}: Noted &
  Missed & {
    readonly line: ResumeEntry["lines"][number];
    readonly kept: readonly string[] | undefined;
  }) {
  return (
    <li>
      {notes === undefined ? (
        <ResumeText
          as="span"
          variant="body"
          isPaged={kept !== undefined}
          className={styles.listText}
        >
          <PlainLines lines={kept} text={line.text} />
        </ResumeText>
      ) : (
        <NotedBullet lineId={line.bankBulletId} text={line.text} lines={kept} />
      )}
      <Misses misses={misses?.lines[line.bankBulletId]} />
    </li>
  );
}

type EntryHeadProps = {
  readonly entry: ResumeEntry;
  readonly layout: EntryLayout | undefined;
};

// A job's role or a project's name, then its dates.
function EntryTop({ entry, layout }: EntryHeadProps) {
  const isPaged = layout !== undefined;
  return (
    <div className={styles.entryTop}>
      <ResumeText
        as="h4"
        variant="role"
        isPaged={isPaged}
        share={layout?.role}
        className={styles.words}
      >
        {entry.heading}
      </ResumeText>
      {entry.dates === null ? null : (
        <ResumeText as="span" variant="dates" isPaged={isPaged}>
          {entry.dates}
        </ResumeText>
      )}
    </div>
  );
}

// The role with its dates, then a job's company and what the job was.
function EntryHead({ entry, layout }: EntryHeadProps) {
  const isPaged = layout !== undefined;
  return (
    <>
      <EntryTop entry={entry} layout={layout} />
      {entry.company === undefined ? null : (
        <ResumeText
          as="p"
          variant="strong"
          isPaged={isPaged}
          share={layout?.company}
          className={styles.underRole}
        >
          {entry.company}
        </ResumeText>
      )}
      {entry.description === undefined ? null : (
        <ResumeText
          as="p"
          variant="description"
          isPaged={isPaged}
          className={styles.underRole}
        >
          <PlainLines lines={layout?.description} text={entry.description} />
        </ResumeText>
      )}
    </>
  );
}

// A project has a name and lines alone. A job may also have dates, its company
// and a description.
function Entry({
  entry,
  layout,
  notes,
  misses,
}: Noted &
  Missed & {
    readonly entry: ResumeEntry;
    readonly layout: EntryLayout | undefined;
  }) {
  return (
    <div className={styles.entry}>
      <EntryHead entry={entry} layout={layout} />
      <ul className={styles.lines}>
        {entry.lines.map((line, index) => (
          <Line
            key={line.bankBulletId}
            line={line}
            kept={layout?.bullets[index]}
            notes={notes}
            misses={misses}
          />
        ))}
      </ul>
    </div>
  );
}

type ParagraphsSection = Extract<SheetSection, { kind: "paragraphs" }>;
type ParagraphsLayout = Extract<SectionLayout, { kind: "paragraphs" }>;

// What the app says of a section while the notes are on, where it has something
// to say.
function ApplicationNote({
  words,
  items = [],
}: {
  readonly words: string | undefined;
  readonly items?: readonly string[];
}) {
  return words === undefined && items.length === 0 ? null : (
    <MissNote variant="app" label="App note" items={items}>
      {words}
    </MissNote>
  );
}

// What stands last under the summary: the app's note, then its misses.
function SummaryEnd({ notes, misses }: Noted & Missed) {
  return (
    <>
      <ApplicationNote
        words={notes?.summary.line}
        items={notes?.summary.gapLines}
      />
      <Misses misses={misses?.summary} />
    </>
  );
}

// A paragraph with its bold words. `pieces` are a noted summary's, which opens
// a card.
function Paragraph({
  text,
  lines,
  bold = [],
  pieces,
  isPaged,
}: {
  readonly isPaged: boolean;
  readonly text: string;
  readonly lines: readonly string[] | undefined;
  readonly bold: readonly BoldSpan[] | undefined;
  readonly pieces: readonly Piece[] | undefined;
}) {
  return (
    <ResumeText
      as="p"
      variant="body"
      isPaged={isPaged}
      className={styles.paragraph}
    >
      {pieces === undefined ? (
        <PlainLines lines={lines} text={text} bold={bold} />
      ) : (
        <NotedSummary>
          <SheetLines lines={lines} pieces={boldedPieces(pieces, bold)} />
        </NotedSummary>
      )}
    </ResumeText>
  );
}

// With notes on, the summary opens a card too, its skills are marked and it has
// the app's note and its misses, under its result lines.
function Paragraphs({
  section,
  layout,
  notes,
  misses,
}: Noted &
  Missed & {
    readonly section: ParagraphsSection;
    // The lines of each paragraph and result line in the PDF.
    readonly layout: ParagraphsLayout | undefined;
  }) {
  const isSummary = section.heading === SUMMARY_HEADING;
  return (
    <>
      {section.paragraphs.map((paragraph, index) => (
        <Paragraph
          key={paragraph}
          isPaged={layout !== undefined}
          text={paragraph}
          lines={layout?.paragraphs[index]}
          bold={section.bold?.paragraphs[index]}
          pieces={isSummary ? notes?.summary.pieces : undefined}
        />
      ))}
      {section.bullets === undefined ? null : (
        <ResultLines
          lines={section.bullets}
          kept={layout?.bullets}
          bold={section.bold?.bullets}
        />
      )}
      {isSummary ? <SummaryEnd notes={notes} misses={misses} /> : null}
    </>
  );
}

// A skill group's name or an earlier role, in bold before the rest of its row.
function LabeledLines({
  lines,
  layout,
  className,
}: {
  readonly lines: readonly SkillLine[];
  // The lines of each row's names in the PDF.
  readonly layout: readonly (readonly string[])[] | undefined;
  readonly className: string;
}) {
  const isPaged = layout !== undefined;
  return lines.map(({ label, names }, index) => (
    <ResumeText
      key={`${label ?? ""} ${names}`}
      as="p"
      variant="body"
      isPaged={isPaged}
      className={className}
    >
      {label === undefined ? null : (
        <>
          <ResumeText as="span" variant="row-label" isPaged={isPaged}>
            {label}
          </ResumeText>{" "}
        </>
      )}
      <PlainLines lines={layout?.[index]} text={names} />
    </ResumeText>
  ));
}

// The skills or the earlier roles. Only the skills have a note of the app.
function Rows({
  section,
  layout,
  notes,
}: Noted & {
  readonly section: Extract<SheetSection, { kind: "skills" | "roles" }>;
  readonly layout: SectionLayout | undefined;
}) {
  const isSkills = section.kind === "skills";
  const skillRow = isSkills ? ` ${styles.skillRow}` : "";
  return (
    <>
      <LabeledLines
        lines={section.lines}
        layout={layout?.kind === "rows" ? layout.rows : undefined}
        className={`${styles.paragraph} ${styles.row}${skillRow}`}
      />
      {isSkills ? <ApplicationNote words={notes?.skillsLine} /> : null}
    </>
  );
}

function SectionBody({
  section,
  layout,
  notes,
  misses,
}: Noted &
  Missed & {
    readonly section: SheetSection;
    readonly layout: SectionLayout | undefined;
  }) {
  if (section.kind === "skills" || section.kind === "roles") {
    return <Rows section={section} layout={layout} notes={notes} />;
  }
  if (section.kind === "entries") {
    const entries = layout?.kind === "entries" ? layout.entries : undefined;
    // Two jobs may have the same role, and a line stands in one entry alone.
    return section.entries.map((entry, index) => (
      <Entry
        key={entry.lines.at(0)?.bankBulletId}
        entry={entry}
        layout={entries?.[index]}
        notes={notes}
        misses={misses}
      />
    ));
  }
  return (
    <Paragraphs
      section={section}
      layout={layout?.kind === "paragraphs" ? layout : undefined}
      notes={notes}
      misses={misses}
    />
  );
}

// The header, then each section under its heading.
function SheetParts({
  sheet: { sections, ...header },
  layout,
  notes,
  misses,
}: Noted &
  Missed & {
    readonly sheet: ResumeSheet;
    readonly layout: ResumeLayout | undefined;
  }) {
  return (
    <>
      <SheetHeader {...header} layout={layout} />
      {sections.map((section, index) => (
        <section key={section.heading} className={styles.section}>
          <ResumeText
            as="h3"
            variant="section-heading"
            isPaged={layout !== undefined}
            className={styles.sectionName}
          >
            {section.heading}
          </ResumeText>
          <SectionBody
            section={section}
            layout={layout?.sections[index]}
            notes={notes}
            misses={misses}
          />
        </section>
      ))}
    </>
  );
}

// The bordered sheet: the words as they were built, the phone number, and the
// notes and misses while notes are on. With the PDF's layout it is, on a
// laptop, the PDF's page.
export function ResumePaper({
  content,
  phone,
  layout,
  notes,
  misses,
  className,
}: Noted &
  Missed & {
    readonly content: ResumeContent;
    readonly phone: string | undefined;
    readonly layout: ResumeLayout | undefined;
    readonly className: string;
  }) {
  const isPaged = layout !== undefined;
  const sheet = (
    <div className={isPaged ? `${className} ${styles.paged}` : className}>
      <ResumePage isPaged={isPaged}>
        <SheetParts
          sheet={sheetOf(content, phone)}
          layout={layout}
          notes={notes}
          misses={misses}
        />
      </ResumePage>
    </div>
  );
  return notes === undefined ? (
    sheet
  ) : (
    <NotedLines resumeId={notes.resumeId} lines={notes.lines}>
      {sheet}
    </NotedLines>
  );
}
