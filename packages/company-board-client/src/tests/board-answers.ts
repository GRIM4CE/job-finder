// Hand-made answers of the four boards, about an invented company, and what the
// collection says of their job.
import { readFileSync } from "node:fs";
import path from "node:path";
import { toCents } from "@job-finder/utilities/cents";
import type { ListedJob } from "../company-board-client.ts";

const FIXTURES = path.join(import.meta.dirname, "..", "..", "test-fixtures");

export function fixtureOf(name: string): Record<string, unknown> {
  const text = readFileSync(path.join(FIXTURES, `${name}.json`), "utf8");
  return JSON.parse(text) as Record<string, unknown>;
}

export const ASHBY_ID = "6f9d2b84-1c3e-4a5f-b7d8-9e0f1a2b3c4d";

export const LISTED: ListedJob = {
  url: "https://job-boards.greenhouse.io/maplelearning/jobs/7453081002",
  title: "Frontend Engineer",
  company: "maplelearning",
  locationText: "Remote",
};

export function yearOf(minimum: number, maximum: number, currency = "USD") {
  return {
    minimumCents: toCents(minimum),
    maximumCents: toCents(maximum),
    period: "year",
    currency,
  };
}

export function hourOf(minimum: number, maximum: number, currency = "USD") {
  return { ...yearOf(minimum, maximum, currency), period: "hour" };
}
