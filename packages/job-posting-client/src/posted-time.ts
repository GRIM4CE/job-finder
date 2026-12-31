import { minutesBefore } from "@job-finder/utilities/moments";

const MINUTES_PER_UNIT: Readonly<Record<string, number>> = {
  second: 0,
  minute: 1,
  hour: 60,
  day: 1440,
  week: 10_080,
  month: 43_200,
  year: 525_600,
};
const AGE =
  /\b(an?|\d{1,3})\+?\s+(second|minute|hour|day|week|month|year)s?\s+ago\b/i;
const NOW_WORDS = /\b(just now|today)\b/i;
const YESTERDAY = /\byesterday\b/i;
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_AND_TIME = /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/;

function minutesOfAge(text: string): number | undefined {
  if (NOW_WORDS.test(text)) {
    return 0;
  }
  if (YESTERDAY.test(text)) {
    return MINUTES_PER_UNIT.day;
  }
  const [, count, unit] = AGE.exec(text) ?? [];
  if (count === undefined || unit === undefined) {
    return undefined;
  }
  const minutes = MINUTES_PER_UNIT[unit.toLowerCase()];
  const amount = count.toLowerCase().startsWith("a") ? 1 : Number(count);
  return minutes === undefined ? undefined : amount * minutes;
}

// A day with no time counts as its last moment, so a job is never taken for
// older than it is.
function momentOfDate(text: string): Date | undefined {
  const isDay = DAY_ONLY.test(text);
  if (!isDay && !DAY_AND_TIME.test(text)) {
    return undefined;
  }
  const moment = new Date(isDay ? `${text}T23:59:59.999Z` : text);
  return Number.isNaN(moment.getTime()) ? undefined : moment;
}

// Reads an age as a site words it ("Reposted 3 Hours Ago") or an ISO 8601 date.
// A job posted again counts from the later posting. It is never in the future.
export function postedAtOf(
  text: string | undefined,
  now: Date,
): Date | undefined {
  if (text === undefined) {
    return undefined;
  }
  const moment = momentOfDate(text.trim());
  if (moment !== undefined) {
    return moment > now ? now : moment;
  }
  const minutes = minutesOfAge(text);
  return minutes === undefined ? undefined : minutesBefore(now, minutes);
}
