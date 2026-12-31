import type {
  BoardSalary,
  FullBoardJob,
} from "@job-finder/database/board-job-queries";
import { isObject } from "@job-finder/utilities/type-checks";
import type { ListedJob } from "./company-board-client.ts";
import { centsOf, fullJobOf, objectsIn, salaryOf } from "./full-job.ts";

const PERIODS: Readonly<Record<string, "year" | "hour">> = {
  "1 YEAR": "year",
  "1 HOUR": "hour",
};

// The summary also lists bonuses and equity, which are not the salary.
function payOf(compensation: unknown): BoardSalary | undefined {
  const components = isObject(compensation)
    ? objectsIn(compensation.summaryComponents)
    : [];
  const salaries = components
    .filter((component) => component.compensationType === "Salary")
    .map((component) => {
      const interval = String(component.interval);
      return {
        figures: [centsOf(component.minValue), centsOf(component.maxValue)],
        currency: component.currencyCode,
        period: Object.hasOwn(PERIODS, interval)
          ? PERIODS[interval]
          : undefined,
      };
    });
  return salaryOf(salaries);
}

// The answer is the company's whole board. "gone" when the job is not on it.
export function readAshbyJob(
  board: Readonly<Record<string, unknown>>,
  id: string,
  listed: ListedJob,
): FullBoardJob | "gone" {
  if (!Array.isArray(board.jobs)) {
    throw new Error("Ashby answered with no list of jobs.");
  }
  const job = objectsIn(board.jobs).find(
    (candidate) => String(candidate.id).toLowerCase() === id.toLowerCase(),
  );
  if (job === undefined) {
    return "gone";
  }
  const others = objectsIn(job.secondaryLocations);
  return fullJobOf(
    {
      title: job.title,
      places: [job.location, ...others.map((other) => other.location)],
      wayOfWorking: job.workplaceType,
      salary: payOf(job.compensation),
      texts: [job.descriptionPlain],
      postedAt: job.publishedAt,
    },
    listed,
  );
}
