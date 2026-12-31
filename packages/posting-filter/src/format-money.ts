import { fromCents } from "@job-finder/utilities/cents";

const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const DOLLARS_AND_CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatDollars(cents: number): string {
  const dollars = fromCents(cents);
  return Number.isInteger(dollars)
    ? WHOLE_DOLLARS.format(dollars)
    : DOLLARS_AND_CENTS.format(dollars);
}
