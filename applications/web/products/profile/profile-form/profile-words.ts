import { fromCents } from "@job-finder/utilities/cents";
import { formatSalaryText } from "./salary-text";

export function salaryFieldText(cents: number | null | undefined): string {
  return cents === null || cents === undefined
    ? ""
    : formatSalaryText(String(Math.floor(fromCents(cents))));
}
