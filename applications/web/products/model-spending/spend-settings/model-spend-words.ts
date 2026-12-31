import { fromCents } from "@job-finder/utilities/cents";

const MICRODOLLARS_PER_CENT = 10_000;
const MICRODOLLARS_PER_DOLLAR = 1_000_000;
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function dollarsText(microdollars: number): string {
  const cents = Math.round(Math.max(microdollars, 0) / MICRODOLLARS_PER_CENT);
  return `$${fromCents(cents).toFixed(2)}`;
}

export function nextMonthStartText(now: Date): string {
  const firstOfNext = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );
  return `${MONTH_NAMES[firstOfNext.getUTCMonth()] ?? ""} 1`;
}

export function dailyLineText(dailyCapDollars: number, now: Date): string {
  return `${dollarsText(dailyCapDollars * MICRODOLLARS_PER_DOLLAR)} a day. Days you don't use carry forward, and the budget starts fresh on ${nextMonthStartText(now)}.`;
}

export function meterValueText(
  spendMicrodollars: number,
  allowanceMicrodollars: number,
): string {
  return `${dollarsText(spendMicrodollars)} of ${dollarsText(allowanceMicrodollars)}`;
}

// With an allowance of 0 the range is 1, so the bar is empty until anything is
// spent.
export function meterRange(
  spendMicrodollars: number,
  allowanceMicrodollars: number,
): { readonly value: number; readonly max: number } {
  if (allowanceMicrodollars <= 0) {
    return { value: spendMicrodollars > 0 ? 1 : 0, max: 1 };
  }
  return {
    value: Math.min(spendMicrodollars, allowanceMicrodollars),
    max: allowanceMicrodollars,
  };
}
