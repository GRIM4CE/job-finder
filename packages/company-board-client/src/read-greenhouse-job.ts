import type {
  BoardSalary,
  FullBoardJob,
} from "@job-finder/database/board-job-queries";
import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import { isObject } from "@job-finder/utilities/type-checks";
import type { ListedJob } from "./company-board-client.ts";
import {
  figuresOf,
  fullJobOf,
  objectsIn,
  type PayRange,
  salaryOf,
} from "./full-job.ts";

// Greenhouse does not say what a figure is for. One under $10,000 is an hour's.
const HOURS_PAY_BELOW_CENTS = 1_000_000;

function figureOf(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function payOf(ranges: unknown): BoardSalary | undefined {
  const paid: readonly PayRange[] = objectsIn(ranges).map((range) => ({
    figures: [figureOf(range.min_cents), figureOf(range.max_cents)],
    currency: range.currency_type,
    period: "year",
  }));
  const highest = Math.max(0, ...paid.flatMap((range) => figuresOf(range)));
  const period = highest < HOURS_PAY_BELOW_CENTS ? "hour" : "year";
  return salaryOf(paid.map((range) => ({ ...range, period })));
}

// The content is HTML with its tags escaped once more, so the first pass gives
// the HTML and the second its text.
function textOf(content: unknown): string {
  return typeof content === "string" ? htmlToText(htmlToText(content)) : "";
}

export function readGreenhouseJob(
  answer: Readonly<Record<string, unknown>>,
  listed: ListedJob,
): FullBoardJob | "gone" {
  const { location } = answer;
  return fullJobOf(
    {
      title: answer.title,
      company: answer.company_name,
      places: [isObject(location) ? location.name : undefined],
      salary: payOf(answer.pay_input_ranges),
      texts: [textOf(answer.content)],
      postedAt: answer.first_published,
    },
    listed,
  );
}
