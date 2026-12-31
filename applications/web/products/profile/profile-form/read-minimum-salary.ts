import { toCents } from "@job-finder/utilities/cents";
import { digitsOf, SALARY_PATTERN } from "./salary-text";

const WHOLE_DOLLARS = new RegExp(`^(?:${SALARY_PATTERN})$`);

export type MinimumSalaryReading =
  | { readonly isRefused: false; readonly cents: number | undefined }
  | { readonly isRefused: true };

const REFUSED: MinimumSalaryReading = { isRefused: true };

export function readMinimumSalary(text: string): MinimumSalaryReading {
  const trimmed = text.trim();
  if (trimmed === "") {
    return { isRefused: false, cents: undefined };
  }
  if (!WHOLE_DOLLARS.test(trimmed)) {
    return REFUSED;
  }
  const dollars = Number(digitsOf(trimmed));
  const cents = toCents(dollars);
  return Number.isSafeInteger(cents) ? { isRefused: false, cents } : REFUSED;
}
