import { hoursAfter } from "@job-finder/utilities/moments";

// After the 1st refusal. A 2nd ends the tries.
const FIRST_WAIT_HOURS = 1;
const RETRY_DELAY_HOURS = [FIRST_WAIT_HOURS] as const;
export const LAST_TRY = RETRY_DELAY_HOURS.length + 1;
const LONGEST_WAIT_HOURS = 24;

export function nextTryAt(
  tries: number,
  retryAfter: Date | undefined,
  now: Date,
): Date {
  const delayHours = RETRY_DELAY_HOURS[tries - 1] ?? LONGEST_WAIT_HOURS;
  const standard = hoursAfter(now, delayHours);
  const wanted =
    retryAfter !== undefined && retryAfter > standard ? retryAfter : standard;
  const latest = hoursAfter(now, LONGEST_WAIT_HOURS);
  return wanted > latest ? latest : wanted;
}
