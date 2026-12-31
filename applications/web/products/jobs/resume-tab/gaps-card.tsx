import { Badge } from "@job-finder/design-system/badge";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { StrengthDot } from "@job-finder/design-system/strength-dot";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import { withNotes } from "../views/page-number";
import { RebuildLine, RebuildStatusLine } from "./rebuild-link";
import type { Gap, GapGroup, ResumeGaps } from "./resume-gaps";
import styles from "./resume-tab.module.scss";

const HEADING_ID = "job-gaps";

type NotesAction = {
  readonly isOn: boolean;
  // The page's address with the notes off.
  readonly address: string;
  // A phone shows them on the resume alone.
  readonly phoneShowHref: string;
};

// A phone's Show notes has its own address; the rest is one link for both
// widths, which keeps the focus as it changes.
function NotesLinks({
  isOn,
  address,
  phoneShowHref,
  isEmptied,
}: NotesAction & { readonly isEmptied: boolean }) {
  return (
    <Text
      as="p"
      variant="small-body"
      className={
        isEmptied
          ? `${styles.notesAction} ${styles.emptied}`
          : styles.notesAction
      }
    >
      <span className={isOn ? undefined : styles.laptopOnly}>
        <Link
          as={RouteLink}
          variant="navigation"
          href={isOn ? address : withNotes(address)}
          shouldScroll={false}
        >
          {isOn ? "Hide notes" : "Show notes"}
        </Link>
      </span>
      {isOn ? null : (
        <span className={styles.phoneOnly}>
          <Link as={RouteLink} variant="navigation" href={phoneShowHref}>
            Show notes
          </Link>
        </span>
      )}
    </Text>
  );
}

// The names and lines are model output and the bank's words (record 0004):
// text only, never markup.
function Entry({
  name,
  kind,
  note,
  strength,
}: Gap & Pick<GapGroup, "strength">) {
  return (
    <li>
      <Text as="p" variant="strong-small-body" className={styles.gapName}>
        <span className={styles.gapDot}>
          <StrengthDot kind={kind} strength={strength} />
        </span>
        {name}
        <span className={styles.screenReaderOnly}>{`, ${kind}`}</span>
      </Text>
      {note === undefined ? null : (
        <Text as="p" variant="hint" className={styles.gapNote}>
          {note}
        </Text>
      )}
    </li>
  );
}

function Group({ label, strength, countText, gaps }: GapGroup) {
  return (
    <section className={styles.gapGroup}>
      <div className={styles.gapGroupTop}>
        <Text as="h3" variant="item-title" className={styles.words}>
          {label}
        </Text>
        <Text as="span" variant="item-count">
          {countText}
        </Text>
      </div>
      <ul className={styles.gapList} aria-label={label}>
        {gaps.map((gap) => (
          <Entry key={gap.askId} {...gap} strength={strength} />
        ))}
      </ul>
    </section>
  );
}

function Groups({
  groups,
  emptyText,
}: Pick<
  Extract<ResumeGaps, { groups: readonly GapGroup[] }>,
  "groups" | "emptyText"
>) {
  return (
    <div className={styles.gapGroups}>
      {emptyText === undefined ? null : (
        <Text as="p" variant="small-muted" className={styles.words}>
          {emptyText}
        </Text>
      )}
      {groups.map((group) => (
        <Group key={group.label} {...group} />
      ))}
    </div>
  );
}

// The heading, with the grade at its right.
function Heading({
  gaps,
  isRebuilding,
}: {
  readonly gaps: ResumeGaps;
  readonly isRebuilding: boolean;
}) {
  return (
    <div className={styles.gapsTop}>
      <Text
        as="h2"
        variant="section-heading"
        id={HEADING_ID}
        tabIndex={-1}
        className={styles.words}
      >
        Gaps
      </Text>
      {gaps.grade === null ? null : (
        <Badge
          tone={gaps.tone}
          className={isRebuilding ? styles.emptied : undefined}
        >
          <span className={styles.screenReaderOnly}>Grade </span>
          {gaps.grade}
        </Badge>
      )}
    </div>
  );
}

// What the resume does not prove of the posting's asks, under its grade. One
// that is out of date can be rebuilt from the foot of the card.
export function GapsCard({
  gaps,
  savedJobId,
  isRebuilding,
  isOutOfDate,
  notesAction,
}: {
  readonly gaps: ResumeGaps;
  readonly savedJobId: number;
  // The grade's badge and the notes link leave their places empty.
  readonly isRebuilding: boolean;
  readonly isOutOfDate: boolean;
  // Undefined when there are no notes to turn on.
  readonly notesAction: NotesAction | undefined;
}) {
  return (
    <Card className={styles.card} aria-labelledby={HEADING_ID}>
      <Heading gaps={gaps} isRebuilding={isRebuilding} />
      <Text as="p" variant="hint" className={styles.words}>
        {gaps.grade === null ? gaps.text : gaps.gradedText}
      </Text>
      {notesAction === undefined ? null : (
        <NotesLinks {...notesAction} isEmptied={isRebuilding} />
      )}
      {gaps.grade === null ? null : <Groups {...gaps} />}
      <RebuildStatusLine isOutOfDate={isOutOfDate} />
      {isOutOfDate ? <RebuildLine savedJobId={savedJobId} /> : null}
    </Card>
  );
}
