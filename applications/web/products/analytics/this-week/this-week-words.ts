import { daysIntoWeek } from "@job-finder/database/application-counts";

export const FINISHED_WEEK_COUNT = 8;
const LAST_DAY_OF_WEEK_OFFSET = 6;

type ThisWeekInput = {
  // The eight finished weeks, oldest first, then this week.
  readonly counts: readonly number[];
  readonly goal: number;
  readonly hasApplications: boolean;
  readonly now: Date;
  readonly timeZone: string;
};

export type ThisWeekText = {
  // The first words of the sentence, which the card sets in bold.
  readonly strongPart: string;
  readonly rest: string;
};

function isLastDayOfWeek(now: Date, timeZone: string): boolean {
  return daysIntoWeek(now, timeZone) === LAST_DAY_OF_WEEK_OFFSET;
}

function pastWeeksText(counts: readonly number[], goal: number): string {
  const finishedWeeks = counts.slice(0, FINISHED_WEEK_COUNT);
  const reachedCount = finishedWeeks.filter((count) => count >= goal).length;
  const total = finishedWeeks.reduce((sum, count) => sum + count, 0);
  const average = Math.round(total / FINISHED_WEEK_COUNT);
  return `You reached it in ${String(reachedCount)} of the last ${String(FINISHED_WEEK_COUNT)} weeks, and averaged ${String(average)} a week.`;
}

export function thisWeekText({
  counts,
  goal,
  hasApplications,
  now,
  timeZone,
}: ThisWeekInput): ThisWeekText {
  const sent = counts.at(-1) ?? 0;
  const pastWeeks = hasApplications ? pastWeeksText(counts, goal) : "";
  if (sent >= goal) {
    return { strongPart: "Goal reached.", rest: pastWeeks };
  }
  const deadline = isLastDayOfWeek(now, timeZone) ? "tonight" : "Saturday";
  const goalSentence = "reaches your goal.";
  return {
    strongPart: `${String(goal - sent)} more by ${deadline}`,
    rest: hasApplications ? `${goalSentence} ${pastWeeks}` : goalSentence,
  };
}
