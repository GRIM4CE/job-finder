import {
  countApplicationsByWeek,
  weekStartsEndingNow,
} from "@job-finder/database/application-counts";
import type { ApplicationHistory } from "@job-finder/database/application-history-queries";
import { Card } from "@job-finder/design-system/card";
import { GoalMeter } from "@job-finder/design-system/goal-meter";
import { Text } from "@job-finder/design-system/text";
import {
  FINISHED_WEEK_COUNT,
  type ThisWeekText,
  thisWeekText,
} from "./this-week-words";
import styles from "./this-week-card.module.scss";

type ThisWeekCardProps = {
  readonly histories: readonly ApplicationHistory[];
  readonly goal: number;
  readonly now: Date;
  readonly timeZone: string;
};

function countThisAndFinishedWeeks(
  histories: readonly ApplicationHistory[],
  now: Date,
  timeZone: string,
): number[] {
  return countApplicationsByWeek(
    histories,
    weekStartsEndingNow(FINISHED_WEEK_COUNT + 1, now, timeZone),
    timeZone,
  );
}

function Count({
  sent,
  goalText,
}: {
  readonly sent: number;
  readonly goalText: string;
}) {
  return (
    <Text as="p" variant="heading" className={styles.count}>
      <Text as="span" variant="figure">
        {String(sent)}
      </Text>
      {goalText}
    </Text>
  );
}

function Sentence({ text }: { readonly text: ThisWeekText }) {
  return (
    <Text as="p" variant="small-body" className={styles.sentence}>
      <Text as="span" variant="strong-small-body">
        {text.strongPart}
      </Text>{" "}
      {text.rest}
    </Text>
  );
}

export function ThisWeekCard({
  histories,
  goal,
  now,
  timeZone,
}: ThisWeekCardProps) {
  const counts = countThisAndFinishedWeeks(histories, now, timeZone);
  const sent = counts.at(-1) ?? 0;
  const goalText = ` of ${String(goal)} applications sent`;
  const words = thisWeekText({
    counts,
    goal,
    hasApplications: histories.length > 0,
    now,
    timeZone,
  });
  return (
    <Card aria-labelledby="this-week-heading">
      <Text
        as="h2"
        variant="item-title"
        id="this-week-heading"
        className={styles.heading}
      >
        This week
      </Text>
      <Count sent={sent} goalText={goalText} />
      <GoalMeter
        value={sent}
        goal={goal}
        label="Applications this week"
        valueText={`${String(sent)}${goalText}`}
        className={styles.meter}
      />
      <Sentence text={words} />
    </Card>
  );
}
