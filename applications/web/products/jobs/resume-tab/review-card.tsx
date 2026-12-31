import type { OwnerNoteRow } from "@job-finder/database/owner-note-queries";
import type {
  ReviewFindingRow,
  ReviewState,
} from "@job-finder/database/review-finding-queries";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { RetryLine } from "../retry-line/retry-line";
import { AddNote, OwnerNotes } from "./owner-notes";
import { retryReview } from "./retry-review-action";
import { type ReviewWords, reviewWordsOf } from "./review-words";
import styles from "./resume-tab.module.scss";

const HEADING_ID = "job-review";

export type ResumeReview = {
  readonly resumeId: number;
  // Null when no review was asked for.
  readonly state: ReviewState | null;
  readonly findings: readonly ReviewFindingRow[];
  readonly ownerNotes: readonly OwnerNoteRow[];
};

// The notes are model output from untrusted posting text (record 0004): text
// only, never markup.
function Comments({
  comments,
}: Pick<Extract<ReviewWords, { kind: "comments" }>, "comments">) {
  return (
    <ul className={styles.reviewList}>
      {comments.map(({ id, kindName, note }) => (
        <li key={id} className={styles.reviewComment}>
          <Text as="p" variant="strong-small-body" className={styles.words}>
            {kindName}
          </Text>
          <Text as="p" variant="small-body" className={styles.words}>
            {note}
          </Text>
        </li>
      ))}
    </ul>
  );
}

function Line({
  resumeId,
  text,
  isBad,
  canRetry,
}: Extract<ReviewWords, { kind: "line" }> & { readonly resumeId: number }) {
  return (
    <RetryLine
      text={text}
      isBad={isBad}
      retry={
        canRetry
          ? { action: retryReview, name: "resumeId", value: resumeId }
          : undefined
      }
      className={styles.words}
    />
  );
}

function Review({
  words,
  resumeId,
}: {
  readonly words: ReviewWords;
  readonly resumeId: number;
}) {
  return words.kind === "comments" ? (
    <Comments comments={words.comments} />
  ) : (
    <Line {...words} resumeId={resumeId} />
  );
}

// Under the Gaps card: the box that writes a note, what a model says of the
// built resume and the owner's notes on it (records 0150, 0151, 0160).
export function ReviewCard({
  resumeId,
  state,
  findings,
  ownerNotes,
}: ResumeReview) {
  const words = state === null ? undefined : reviewWordsOf(state, findings);
  return (
    <Card className={styles.card} aria-labelledby={HEADING_ID}>
      <div className={styles.reviewTop}>
        <Text
          as="h2"
          variant="section-heading"
          id={HEADING_ID}
          className={styles.words}
        >
          Review
        </Text>
        {words?.kind === "comments" ? (
          <Text as="span" variant="small-muted">
            {words.countText}
          </Text>
        ) : null}
      </div>
      <AddNote resumeId={resumeId} about="resume" label="Your note" />
      {words === undefined ? null : (
        <div className={styles.reviewPart}>
          <Review words={words} resumeId={resumeId} />
        </div>
      )}
      <OwnerNotes notes={ownerNotes} />
    </Card>
  );
}
