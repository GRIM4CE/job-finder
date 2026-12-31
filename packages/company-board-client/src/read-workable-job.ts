import type {
  BoardSalary,
  FullBoardJob,
} from "@job-finder/database/board-job-queries";
import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import type { ListedJob } from "./company-board-client.ts";
import {
  centsOf,
  fullJobOf,
  joinedTexts,
  objectsIn,
  salaryOf,
} from "./full-job.ts";

const PERIODS: Readonly<Record<string, "year" | "hour">> = {
  year: "year",
  hour: "hour",
};

function payOf(
  answer: Readonly<Record<string, unknown>>,
): BoardSalary | undefined {
  const frequency = String(answer.salary_frequency);
  return salaryOf([
    {
      figures: [centsOf(answer.salary_from), centsOf(answer.salary_to)],
      currency: answer.salary_currency_iso_code,
      period: Object.hasOwn(PERIODS, frequency)
        ? PERIODS[frequency]
        : undefined,
    },
  ]);
}

function placesOf(locations: unknown): readonly string[] {
  return objectsIn(locations)
    .filter((location) => location.hidden !== true)
    .map((location) =>
      joinedTexts([location.city, location.region, location.country], ", "),
    );
}

function textOf(html: unknown): string {
  return typeof html === "string" ? htmlToText(html) : "";
}

export function readWorkableJob(
  answer: Readonly<Record<string, unknown>>,
  listed: ListedJob,
): FullBoardJob | "gone" {
  return fullJobOf(
    {
      title: answer.title,
      places: placesOf(answer.locations),
      wayOfWorking: answer.workplace,
      salary: payOf(answer),
      texts: [answer.description, answer.requirements, answer.benefits].map(
        textOf,
      ),
      postedAt: answer.published,
    },
    listed,
  );
}
