import type { JobDetails } from "@job-finder/database/job-details-queries";
import { parseScoreReasons } from "@job-finder/database/score-queries";
import { RESUME_BUILT_NOTE } from "@job-finder/database/resume-queries";
import { CLOSED_BY_APP_NOTE } from "@job-finder/database/silent-applications";
import type { StatusEventRow } from "@job-finder/database/saved-job-queries";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import {
  dateAndClockText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { statusName } from "../views/jobs-views";
import styles from "./job-page.module.scss";

type ScoreRowProps = {
  readonly name: string;
  readonly score: number;
  // Undefined when the stored reasons cannot be read: the number stands alone.
  readonly reason: string | undefined;
};

function ScoreRow({ name, score, reason }: ScoreRowProps) {
  return (
    <div className={styles.scoreRow}>
      <dt>
        <Text as="span" variant="strong-body">
          {name}
        </Text>
      </dt>
      <dd className={styles.scoreNumber}>
        <Text as="span" variant="strong-body">
          {String(score)}
        </Text>
      </dd>
      {reason === undefined ? null : (
        <dd className={styles.scoreReason}>
          <Text as="p" variant="small-body" className={styles.reasonText}>
            {reason}
          </Text>
        </dd>
      )}
    </div>
  );
}

// No score, no card. The reasons are model output from untrusted posting text:
// text only.
export function ScoreCard({
  job,
}: {
  readonly job: Pick<
    JobDetails,
    "can_do" | "want_it" | "worth_applying" | "reasons"
  >;
}) {
  const { can_do: canDo, want_it: wantIt, worth_applying: worth } = job;
  if (canDo === null || wantIt === null || worth === null) {
    return null;
  }
  const reasons = parseScoreReasons(job.reasons);
  return (
    <Card className={styles.card} aria-labelledby="job-score">
      <Text
        as="h2"
        variant="section-heading"
        id="job-score"
        className={styles.cardHeading}
      >
        Score
      </Text>
      <dl className={styles.scores}>
        <ScoreRow
          name="Worth applying"
          score={worth}
          reason={reasons?.worthApplying}
        />
        <ScoreRow name="Can do" score={canDo} reason={reasons?.canDo} />
        <ScoreRow name="Want it" score={wantIt} reason={reasons?.wantIt} />
      </dl>
    </Card>
  );
}

function moveText(event: StatusEventRow): string {
  const to = statusName(event.to_status);
  return event.from_status === null
    ? to
    : `${statusName(event.from_status)} to ${to}`;
}

// The notes of the app's own moves, which History shows.
const SHOWN_NOTES: readonly (string | null)[] = [
  CLOSED_BY_APP_NOTE,
  RESUME_BUILT_NOTE,
];

// Newest first, each with its whole date and time: the owner uses them as a
// record of when a job was applied to.
export function HistoryCard({
  history,
}: {
  readonly history: readonly StatusEventRow[];
}) {
  const timeZone = serverTimeZone();
  return (
    <Card className={styles.card} aria-labelledby="job-history">
      <Text
        as="h2"
        variant="section-heading"
        id="job-history"
        className={styles.cardHeading}
      >
        History
      </Text>
      <ul className={styles.history}>
        {history.map((event) => (
          <li key={event.id} className={styles.event}>
            {event.to_status === "applied" ? (
              <span className={styles.appliedDot} aria-hidden="true" />
            ) : null}
            <Text as="span" variant="body">
              {moveText(event)}
            </Text>
            <Text as="span" variant="hint">
              {dateAndClockText(event.at, timeZone)}
            </Text>
            {SHOWN_NOTES.includes(event.note) ? (
              <Text as="span" variant="hint">
                {event.note}
              </Text>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
