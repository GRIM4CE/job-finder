import type {
  BoardSalary,
  FullBoardJob,
} from "@job-finder/database/board-job-queries";
import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import { isObject, isTextList } from "@job-finder/utilities/type-checks";
import type { ListedJob } from "./company-board-client.ts";
import {
  centsOf,
  fullJobOf,
  joinedTexts,
  objectsIn,
  salaryOf,
} from "./full-job.ts";

const PERIODS: Readonly<Record<string, "year" | "hour">> = {
  "per-year-salary": "year",
  "per-hour-wage": "hour",
};

function payOf(range: unknown): BoardSalary | undefined {
  if (!isObject(range)) {
    return undefined;
  }
  const interval = String(range.interval);
  return salaryOf([
    {
      figures: [centsOf(range.min), centsOf(range.max)],
      currency: range.currency,
      period: Object.hasOwn(PERIODS, interval) ? PERIODS[interval] : undefined,
    },
  ]);
}

function placesOf(categories: unknown): readonly unknown[] {
  if (!isObject(categories)) {
    return [];
  }
  const { allLocations, location } = categories;
  return isTextList(allLocations) && allLocations.length > 0
    ? allLocations
    : [location];
}

// Each list is a heading and the HTML of its items.
function listTextOf(list: Readonly<Record<string, unknown>>): string {
  const items =
    typeof list.content === "string" ? htmlToText(list.content) : "";
  return joinedTexts([list.text, items], "\n");
}

export function readLeverJob(
  answer: Readonly<Record<string, unknown>>,
  listed: ListedJob,
): FullBoardJob | "gone" {
  return fullJobOf(
    {
      title: answer.text,
      places: placesOf(answer.categories),
      wayOfWorking: answer.workplaceType,
      salary: payOf(answer.salaryRange),
      texts: [
        answer.descriptionPlain,
        ...objectsIn(answer.lists).map(listTextOf),
        answer.additionalPlain,
      ],
      postedAt: answer.createdAt,
    },
    listed,
  );
}
