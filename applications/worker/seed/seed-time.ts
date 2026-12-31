import { daysBefore, hoursBefore } from "@job-finder/utilities/moments";

export const HOURS_PER_DAY = 24;

export function hoursAgo(hours: number): string {
  return hoursBefore(new Date(), hours).toISOString();
}

export function daysAgo(days: number): string {
  return daysBefore(new Date(), days).toISOString();
}
