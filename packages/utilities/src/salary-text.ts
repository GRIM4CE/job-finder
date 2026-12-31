import { fromCents } from "./cents.ts";

const AMOUNT_FORMAT = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** An amount range in whole cents, with its period and ISO 4217 currency code. */
export type SalaryParts = {
  readonly minimumCents: number;
  readonly maximumCents: number;
  readonly period: "year" | "hour";
  readonly currency: string;
};

/** Writes cents as a plain number with grouping, such as "120,000". */
export function amountText(cents: number): string {
  return AMOUNT_FORMAT.format(fromCents(cents));
}

/** Writes cents as a figure, with a dollar sign only for USD. */
export function figureText(cents: number, currency: string): string {
  return currency === "USD" ? `$${amountText(cents)}` : amountText(cents);
}

/** Writes the period of a salary, such as "a year" or "EUR an hour". */
export function salaryEndText(
  salary: Pick<SalaryParts, "currency" | "period">,
): string {
  const code = salary.currency === "USD" ? "" : `${salary.currency} `;
  return `${code}${salary.period === "year" ? "a year" : "an hour"}`;
}

/** Writes a salary range with its period, such as "$120,000 to $150,000 a year". */
export function salaryText(salary: SalaryParts): string {
  const minimum = figureText(salary.minimumCents, salary.currency);
  const maximum = figureText(salary.maximumCents, salary.currency);
  return `${minimum} to ${maximum} ${salaryEndText(salary)}`;
}
