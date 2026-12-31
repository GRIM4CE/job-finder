import {
  countApplicationsByDay,
  countApplicationsByWeek,
  countLiveInterviewsByDay,
  countLiveInterviewsByWeek,
  countRejectionsByDay,
  countRejectionsByWeek,
  dayStartsEndingThisWeek,
  daysIntoWeek,
} from "@job-finder/database/application-counts";
import type { ApplicationHistory } from "@job-finder/database/application-history-queries";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import {
  WeeklyColumns,
  type WeeklyColumn,
} from "@job-finder/design-system/weekly-columns";
import { weekStart } from "@job-finder/utilities/time-formatting";
import { type AnalyticsRange, isDayRange } from "../range/analytics-range";
import { dayColumns, weekColumns } from "./weekly-graph-columns";
import {
  daysSentence,
  type SentencePart,
  weeksSentence,
} from "./weekly-graph-words";
import styles from "./weekly-graph-card.module.scss";

type WeeklyGraphCardProps = {
  readonly range: AnalyticsRange;
  // The Sunday of each week of the range, oldest first, this week last.
  readonly weekStarts: readonly string[];
  readonly histories: readonly ApplicationHistory[];
  readonly goal: number;
  readonly now: Date;
  readonly timeZone: string;
};

type LegendEntry = {
  readonly name: string;
  readonly swatch: "at-goal" | "under-goal" | "line" | "rejections-line";
};

type GraphContent = {
  readonly columns: WeeklyColumn[];
  readonly sentence: readonly SentencePart[] | undefined;
  readonly legend: readonly LegendEntry[];
  readonly footer: string;
  readonly scaleStep: number;
  readonly hasGoalLine: boolean;
};

const WEEK_SCALE_STEP = 5;
const DAY_SCALE_STEP = 2;
const DAYS_PER_WEEK = 7;

const AT_GOAL_ENTRY = { name: "Week at your goal", swatch: "at-goal" } as const;
const UNDER_GOAL_ENTRY = {
  name: "Week under it",
  swatch: "under-goal",
} as const;
const SENT_THAT_DAY_ENTRY = {
  name: "Sent that day",
  swatch: "under-goal",
} as const;
const INTERVIEWS_LIVE_ENTRY = {
  name: "Interviews live",
  swatch: "line",
} as const;

const REJECTIONS_ENTRY = {
  name: "Rejections",
  swatch: "rejections-line",
} as const;

const SWATCH_CLASSES = {
  "at-goal": styles.atGoal,
  "under-goal": styles.underGoal,
  line: styles.liveLine,
  "rejections-line": styles.rejectionsLine,
};

function liveNowCount(histories: readonly ApplicationHistory[]): number {
  return histories.filter((history) => history.status === "interviewing")
    .length;
}

function dayContent({
  weekStarts,
  histories,
  now,
  timeZone,
}: WeeklyGraphCardProps): GraphContent {
  const weekCount = weekStarts.length;
  const counts = countApplicationsByDay(histories, now, timeZone, weekCount);
  const liveCounts = countLiveInterviewsByDay(
    histories,
    now,
    timeZone,
    weekCount,
  );
  const rejectionCounts = countRejectionsByDay(
    histories,
    now,
    timeZone,
    weekCount,
  );
  const sent = counts.reduce((sum, count) => sum + count, 0);
  return {
    columns: dayColumns({
      dayStarts: dayStartsEndingThisWeek(weekCount, now, timeZone),
      counts,
      liveCounts,
      rejectionCounts,
      todayIndex: daysIntoWeek(now, timeZone) + (weekCount - 1) * DAYS_PER_WEEK,
    }),
    sentence: daysSentence(sent, liveNowCount(histories)),
    legend: [SENT_THAT_DAY_ENTRY, INTERVIEWS_LIVE_ENTRY, REJECTIONS_ENTRY],
    footer: "Tap a day for its numbers.",
    scaleStep: DAY_SCALE_STEP,
    hasGoalLine: false,
  };
}

function weekSentence(
  { weekStarts, histories, goal, timeZone }: WeeklyGraphCardProps,
  counts: readonly number[],
  liveCounts: readonly number[],
): readonly SentencePart[] | undefined {
  const firstApplication = histories[0];
  return firstApplication === undefined
    ? undefined
    : weeksSentence({
        counts,
        weekStarts,
        firstApplicationWeek: weekStart(firstApplication.appliedAt, timeZone),
        goal,
        liveCounts,
        liveNow: liveNowCount(histories),
      });
}

function weekContent(props: WeeklyGraphCardProps): GraphContent {
  const { range, weekStarts, histories, goal, timeZone } = props;
  const counts = countApplicationsByWeek(histories, weekStarts, timeZone);
  const liveCounts = countLiveInterviewsByWeek(histories, weekStarts, timeZone);
  const rejectionCounts = countRejectionsByWeek(
    histories,
    weekStarts,
    timeZone,
  );
  const swipeHint = range === "year" ? " Swipe back for earlier weeks." : "";
  return {
    columns: weekColumns({
      weekStarts,
      counts,
      liveCounts,
      rejectionCounts,
      goal,
    }),
    sentence: weekSentence(props, counts, liveCounts),
    legend: [
      AT_GOAL_ENTRY,
      UNDER_GOAL_ENTRY,
      INTERVIEWS_LIVE_ENTRY,
      REJECTIONS_ENTRY,
    ],
    footer: `Tap a week for its numbers.${swipeHint}`,
    scaleStep: WEEK_SCALE_STEP,
    hasGoalLine: true,
  };
}

function Sentence({ parts }: { readonly parts: readonly SentencePart[] }) {
  return (
    <Text as="p" variant="small-body" className={styles.sentence}>
      {parts.map((part) => (
        <Text
          key={part.text}
          as="span"
          variant={part.isStrong ? "strong-small-body" : "small-body"}
        >
          {part.text}
        </Text>
      ))}
    </Text>
  );
}

function Legend({ entries }: { readonly entries: readonly LegendEntry[] }) {
  return (
    <ul className={styles.legend}>
      {entries.map((entry) => (
        <li key={entry.name} className={styles.legendEntry}>
          <span aria-hidden="true" className={SWATCH_CLASSES[entry.swatch]} />
          <Text as="span" variant="small-body">
            {entry.name}
          </Text>
        </li>
      ))}
    </ul>
  );
}

export function WeeklyGraphCard(props: WeeklyGraphCardProps) {
  const content = isDayRange(props.range)
    ? dayContent(props)
    : weekContent(props);
  return (
    <Card aria-labelledby="weekly-graph-heading">
      <Text
        as="h2"
        variant="item-title"
        id="weekly-graph-heading"
        className={styles.heading}
      >
        Is applying turning into interviews?
      </Text>
      {content.sentence === undefined ? undefined : (
        <Sentence parts={content.sentence} />
      )}
      <Legend entries={content.legend} />
      <WeeklyColumns
        key={props.range}
        weeks={content.columns}
        goal={content.hasGoalLine ? props.goal : undefined}
        footer={content.footer}
        scaleStep={content.scaleStep}
      />
    </Card>
  );
}
