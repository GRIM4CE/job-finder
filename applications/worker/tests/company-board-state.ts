// Invented rows of the collection of company boards and a client that gives
// them, for the tests of the check and the sort.
import { gzipSync } from "node:zlib";
import type { CompanyBoardClient } from "@job-finder/company-board-client/company-board-client";
import { addBoardPosting } from "@job-finder/database/add-board-posting";
import type { FullBoardJob } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { hoursBefore, minutesBefore } from "@job-finder/utilities/moments";
import { vi } from "vitest";
import { NOW } from "./board-state.ts";

export function linkOf(id: number): string {
  return `https://job-boards.greenhouse.io/maplelearning/jobs/${String(id)}`;
}

// Each id is a minute older than the one before, unless a time is given.
export function collectionRow(
  id: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    company: "maplelearning",
    title: "Frontend Engineer",
    location: "Remote, United States",
    url: linkOf(id),
    ats: "Greenhouse",
    is_recruiter: false,
    first_seen: minutesBefore(NOW, id).toISOString(),
    ...overrides,
  };
}

export const FULL_JOB: FullBoardJob = {
  title: "Senior Frontend Engineer",
  company: "Maple Learning",
  locationText: "Austin, Texas (remote)",
  salary: {
    minimumCents: 16_500_000,
    maximumCents: 21_500_000,
    period: "year",
    currency: "USD",
  },
  description: "Build the lesson editor.",
  postedAt: "2026-12-09T08:00:00.000Z",
};

type CollectionAnswers = {
  // One list of rows for each file, gzipped, or bytes given as they are.
  readonly files?: readonly (readonly unknown[] | Uint8Array)[];
  // Hours before NOW.
  readonly age?: number;
  // What the company's board gives for every job.
  readonly job?: FullBoardJob | "gone" | Error;
};

async function* whole(bytes: Uint8Array) {
  yield await Promise.resolve(bytes);
}

export function companyClient({
  files = [],
  age = 0,
  job = FULL_JOB,
}: CollectionAnswers = {}) {
  const chunks = files.map((_file, index) => String(index));
  return {
    readManifest: vi.fn(() =>
      Promise.resolve({
        last_updated: hoursBefore(NOW, age).toISOString(),
        chunks,
      }),
    ),
    readChunk: vi.fn((fileName: string) => {
      const file = files[Number(fileName)] ?? [];
      return Promise.resolve(
        whole(
          file instanceof Uint8Array ? file : gzipSync(JSON.stringify(file)),
        ),
      );
    }),
    readJob: vi.fn<CompanyBoardClient["readJob"]>(() =>
      job instanceof Error ? Promise.reject(job) : Promise.resolve(job),
    ),
  };
}

// A job on Search already, under the name a company's own board gives.
export function insertKnownPosting(database: Database): void {
  const postingId = addBoardPosting(
    database,
    {
      board: "himalayas",
      url: "https://jobs.example.com/known",
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      locationText: undefined,
      salary: undefined,
      description: "Build the lesson editor.",
      postedAt: undefined,
    },
    NOW,
  );
  insertFilterVerdict(database, {
    postingId,
    profileVersionId: undefined,
    rule: "salary",
    outcome: "pass",
    reason: "No pay shown.",
    createdAt: NOW.toISOString(),
  });
}
