import { dayText, shortDateText } from "@job-finder/utilities/time-formatting";

export function passkeyDatesText(
  createdAt: string,
  lastUsedAt: string | null,
  now: Date,
  timeZone: string,
): string {
  const added = `Added ${shortDateText(createdAt, timeZone)}`;
  return lastUsedAt === null
    ? added
    : `${added}, used ${dayText(lastUsedAt, now, timeZone)}`;
}
