import { weekStartsEndingNow } from "@job-finder/database/application-counts";
import type { ApplicationHistory } from "@job-finder/database/application-history-queries";
import { NothingToChartCard } from "../first-application/nothing-to-chart-card";
import {
  type AnalyticsRange,
  RANGE_WEEK_COUNTS,
  rangeDatesText,
} from "../range/analytics-range";
import { RangeLinks } from "../range/range-links";
import { WeeklyGraphCard } from "./weekly-graph-card";

type WeeklyGraphSectionProps = {
  readonly range: AnalyticsRange;
  readonly histories: readonly ApplicationHistory[];
  readonly goal: number;
  readonly now: Date;
  readonly timeZone: string;
};

export function WeeklyGraphSection({
  range,
  histories,
  goal,
  now,
  timeZone,
}: WeeklyGraphSectionProps) {
  if (histories.length === 0) {
    return <NothingToChartCard />;
  }
  const weekStarts = weekStartsEndingNow(
    RANGE_WEEK_COUNTS[range],
    now,
    timeZone,
  );
  return (
    <>
      <RangeLinks
        range={range}
        datesText={rangeDatesText(weekStarts[0] ?? "", now, timeZone)}
      />
      <WeeklyGraphCard
        range={range}
        weekStarts={weekStarts}
        histories={histories}
        goal={goal}
        now={now}
        timeZone={timeZone}
      />
    </>
  );
}
