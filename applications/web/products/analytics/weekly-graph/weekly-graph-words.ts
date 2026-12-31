// A sentence in pieces, so the card can set the numbers in bold.
export type SentencePart = {
  readonly text: string;
  readonly isStrong: boolean;
};

type WeeksSentenceInput = {
  // One per week of the range, oldest first, ending with this week.
  readonly counts: readonly number[];
  readonly weekStarts: readonly string[];
  // The Sunday of the week of the first application.
  readonly firstApplicationWeek: string;
  readonly goal: number;
  // The live interviews of each week, as `counts` lists the applications.
  readonly liveCounts: readonly number[];
  // Jobs in Interviewing now.
  readonly liveNow: number;
};

function plain(text: string): SentencePart {
  return { text, isStrong: false };
}

function strong(text: string): SentencePart {
  return { text, isStrong: true };
}

// Weeks before the first application are not finished weeks of this sentence,
// so a new owner is not told they missed them.
function finishedWeekCounts({
  counts,
  weekStarts,
  firstApplicationWeek,
}: WeeksSentenceInput): number[] {
  return counts.slice(0, -1).filter((_count, index) => {
    const start = weekStarts[index];
    return start !== undefined && start >= firstApplicationWeek;
  });
}

function liveInterviewsText(count: number): string {
  if (count === 0) {
    return "No interviews live now";
  }
  return `${String(count)} ${count === 1 ? "interview" : "interviews"} live now`;
}

function busiestTail(liveNow: number, busiest: number): string {
  if (liveNow < busiest) {
    return `, down from ${String(busiest)} at the busiest.`;
  }
  return liveNow > 0 ? ", the most in this range." : ".";
}

function goalSentence(input: WeeksSentenceInput): readonly SentencePart[] {
  const finished = finishedWeekCounts(input);
  if (finished.length === 0) {
    return [];
  }
  const reached = finished.filter((count) => count >= input.goal).length;
  const weekWord = finished.length === 1 ? "week" : "weeks";
  return [
    plain(" You reached "),
    strong(String(input.goal)),
    plain(" in "),
    strong(`${String(reached)} of ${String(finished.length)}`),
    plain(` finished ${weekWord}.`),
  ];
}

export function weeksSentence(
  input: WeeksSentenceInput,
): readonly SentencePart[] {
  const busiest = Math.max(...input.liveCounts);
  return [
    strong(liveInterviewsText(input.liveNow)),
    plain(busiestTail(input.liveNow, busiest)),
    ...goalSentence(input),
  ];
}

function liveNowText(liveNow: number): string {
  if (liveNow === 0) {
    return "none";
  }
  return `${String(liveNow)} ${liveNow === 1 ? "interview" : "interviews"}`;
}

export function daysSentence(
  sent: number,
  liveNow: number,
): readonly SentencePart[] {
  const word = sent === 1 ? "application" : "applications";
  return [
    strong(`${String(sent)} ${word}`),
    plain(` in the last 2 weeks, with ${liveNowText(liveNow)} live now.`),
  ];
}
