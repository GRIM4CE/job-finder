import { weekStartsEndingNow } from "@job-finder/database/application-counts";
import type { ApplicationHistory } from "@job-finder/database/application-history-queries";
import {
  type OutcomeSummary,
  summarizeOutcomes,
} from "@job-finder/database/application-outcomes";
import { Card } from "@job-finder/design-system/card";
import { CountBars } from "@job-finder/design-system/count-bars";
import { Text } from "@job-finder/design-system/text";
import {
  type AnalyticsRange,
  RANGE_WEEK_COUNTS,
} from "../range/analytics-range";
import {
  type OutcomeSentence,
  outcomeRates,
  replyTimeSentence,
  sentSentence,
  standingRows,
} from "./outcome-words";
import styles from "./outcomes-card.module.scss";

type OutcomesCardProps = {
  readonly range: AnalyticsRange;
  readonly histories: readonly ApplicationHistory[];
  readonly now: Date;
  readonly timeZone: string;
};

function Sentence({
  sentence,
  className,
}: {
  readonly sentence: OutcomeSentence;
  readonly className: string;
}) {
  return (
    <Text as="p" variant="small-body" className={className}>
      {sentence.strongPart === "" ? undefined : (
        <Text as="span" variant="strong-small-body">
          {sentence.strongPart}
        </Text>
      )}
      {sentence.rest}
    </Text>
  );
}

function Rates({ summary }: { readonly summary: OutcomeSummary }) {
  return (
    <ul className={styles.rates}>
      {outcomeRates(summary).map((rate) => (
        <li key={rate.words} className={styles.rate}>
          <Text as="span" variant="rate">
            {rate.figure}
          </Text>
          <Text as="span" variant="strong-small-body">
            {rate.words}
          </Text>
          <Text as="span" variant="small-body">
            {rate.countText}
          </Text>
        </li>
      ))}
    </ul>
  );
}

function summarizeRange(
  range: AnalyticsRange,
  histories: readonly ApplicationHistory[],
  now: Date,
  timeZone: string,
): OutcomeSummary {
  const [firstWeekStart = ""] = weekStartsEndingNow(
    RANGE_WEEK_COUNTS[range],
    now,
    timeZone,
  );
  return summarizeOutcomes(histories, firstWeekStart, timeZone);
}

export function OutcomesCard({
  range,
  histories,
  now,
  timeZone,
}: OutcomesCardProps) {
  if (histories.length === 0) {
    return undefined;
  }
  const summary = summarizeRange(range, histories, now, timeZone);
  return (
    <Card aria-labelledby="outcomes-heading">
      <Text
        as="h2"
        variant="item-title"
        id="outcomes-heading"
        className={styles.heading}
      >
        What came of what I sent?
      </Text>
      <Sentence
        sentence={sentSentence(summary.sent, summary.waiting)}
        className={styles.sentence}
      />
      <Rates summary={summary} />
      <Text as="h3" variant="item-title" className={styles.standingHeading}>
        Where they stand today
      </Text>
      <CountBars rows={standingRows(summary)} />
      <Sentence
        sentence={replyTimeSentence(summary.replyDays)}
        className={styles.replyTime}
      />
    </Card>
  );
}
