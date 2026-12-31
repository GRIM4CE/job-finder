import type { JobDetails } from "@job-finder/database/job-details-queries";
import {
  figureText,
  salaryEndText,
  salaryText,
} from "@job-finder/utilities/salary-text";

type SalaryColumns = Pick<
  JobDetails,
  | "salary_minimum_cents"
  | "salary_maximum_cents"
  | "salary_period"
  | "salary_currency"
>;

// "$120,000 to $150,000 a year", or "$120,000 a year" for a single figure, which
// the listing stores as both ends. Undefined when the listing left out any of
// the four columns.
export function payTextOf(job: SalaryColumns): string | undefined {
  const {
    salary_minimum_cents: minimumCents,
    salary_maximum_cents: maximumCents,
    salary_period: period,
    salary_currency: currency,
  } = job;
  if (
    minimumCents === null ||
    maximumCents === null ||
    period === null ||
    currency === null
  ) {
    return undefined;
  }
  if (minimumCents !== maximumCents) {
    return salaryText({ minimumCents, maximumCents, period, currency });
  }
  return `${figureText(minimumCents, currency)} ${salaryEndText({ period, currency })}`;
}
