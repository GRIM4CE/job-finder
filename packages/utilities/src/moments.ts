const MILLISECONDS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

const MILLISECONDS_PER_MINUTE = MILLISECONDS_PER_SECOND * SECONDS_PER_MINUTE;
const MILLISECONDS_PER_HOUR = MILLISECONDS_PER_MINUTE * MINUTES_PER_HOUR;
const MILLISECONDS_PER_DAY = MILLISECONDS_PER_HOUR * HOURS_PER_DAY;

/** Returns the moment the given number of seconds after a moment. */
export function secondsAfter(moment: Date, seconds: number): Date {
  return new Date(moment.getTime() + seconds * MILLISECONDS_PER_SECOND);
}

/** Returns the moment the given number of minutes after a moment. */
export function minutesAfter(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() + minutes * MILLISECONDS_PER_MINUTE);
}

/** Returns the moment the given number of hours after a moment. */
export function hoursAfter(moment: Date, hours: number): Date {
  return new Date(moment.getTime() + hours * MILLISECONDS_PER_HOUR);
}

/** Returns the moment the given number of days after a moment. */
export function daysAfter(moment: Date, days: number): Date {
  return new Date(moment.getTime() + days * MILLISECONDS_PER_DAY);
}

/** Returns the moment the given number of minutes before a moment. */
export function minutesBefore(moment: Date, minutes: number): Date {
  return new Date(moment.getTime() - minutes * MILLISECONDS_PER_MINUTE);
}

/** Returns the moment the given number of hours before a moment. */
export function hoursBefore(moment: Date, hours: number): Date {
  return new Date(moment.getTime() - hours * MILLISECONDS_PER_HOUR);
}

/** Returns the moment the given number of days before a moment. */
export function daysBefore(moment: Date, days: number): Date {
  return new Date(moment.getTime() - days * MILLISECONDS_PER_DAY);
}
