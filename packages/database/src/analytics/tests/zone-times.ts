export const ZONES = [
  ["UTC", "Z"],
  ["-05:00", "-05:00"],
] as const;

// A wall-clock time in the zone, as the instant a move would be stored at.
export function localTime(wallClock: string, offset: string): string {
  return new Date(`${wallClock}${offset}`).toISOString();
}
