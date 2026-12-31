import type { FeedbackEntry } from "@job-finder/database/resume-feedback-queries";
import { Button } from "@job-finder/design-system/button";
import { Link } from "@job-finder/design-system/link";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { ClipboardTextButton } from "../clipboard-text-button/clipboard-text-button";
import { archivedReviewsAddress } from "../quality-parts/quality-parts";
import { archiveFeedback } from "./archive-feedback-action";
import {
  documentDayText,
  resumeReviewsWordsOf,
  REVIEWS_AND_NOTES_HEADING,
  type ShownEntry,
} from "./resume-reviews-text";
import styles from "./resume-reviews.module.scss";

// A comment is model output, a note the owner's text and a keyword the
// posting's (record 0004): text only, never markup.
function Entry({ words, countText, seenAgainText, lines }: ShownEntry) {
  return (
    <li className={styles.entry}>
      <div className={styles.top}>
        <Text as="h3" variant="item-title" className={styles.words}>
          {words}
        </Text>
        <Text as="span" variant="item-count" className={styles.count}>
          {countText}
        </Text>
      </div>
      {seenAgainText === undefined ? null : (
        <Text as="p" variant="hint" className={styles.words}>
          {seenAgainText}
        </Text>
      )}
      <ul className={styles.lines}>
        {lines.map(({ key, text, company }) => (
          <li key={key} className={styles.line}>
            <Text as="p" variant="small-body" className={styles.words}>
              {text}
            </Text>
            <Text as="p" variant="hint" className={styles.words}>
              {company}
            </Text>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function Entries({
  entries,
}: {
  readonly entries: readonly ShownEntry[];
}) {
  return (
    <ul className={styles.entries}>
      {entries.map((entry) => (
        <Entry key={entry.id} {...entry} />
      ))}
    </ul>
  );
}

// The way to the Archived page, and "Archive all". With neither, no foot.
function Foot({
  hasArchive,
  hasEntry,
}: {
  readonly hasArchive: boolean;
  readonly hasEntry: boolean;
}) {
  if (!hasArchive && !hasEntry) {
    return null;
  }
  return (
    <div className={styles.foot}>
      {hasArchive ? (
        <Text as="span" variant="small-body">
          <Link
            as={RouteLink}
            variant="navigation"
            href={archivedReviewsAddress()}
          >
            Archived
          </Link>
        </Text>
      ) : null}
      {hasEntry ? (
        <form action={archiveFeedback} className={styles.archiveAll}>
          <Button variant="small-text" type="submit">
            Archive all
          </Button>
        </form>
      ) : null}
    </div>
  );
}

export function ResumeReviewsCard({
  feedback,
  hasArchive,
}: {
  readonly feedback: readonly FeedbackEntry[];
  readonly hasArchive: boolean;
}) {
  const timeZone = serverTimeZone();
  const day = documentDayText(new Date(), timeZone);
  const words = resumeReviewsWordsOf(feedback, day, timeZone);
  return (
    <SectionCard
      heading={REVIEWS_AND_NOTES_HEADING}
      headingAside={
        words.kind === "list" ? (
          <ClipboardTextButton text={words.copyText} />
        ) : undefined
      }
    >
      {words.kind === "list" ? (
        <Entries entries={words.entries} />
      ) : (
        <Text as="p" variant="small-muted" className={styles.nothing}>
          {words.text}
        </Text>
      )}
      <Foot hasArchive={hasArchive} hasEntry={words.kind === "list"} />
    </SectionCard>
  );
}
