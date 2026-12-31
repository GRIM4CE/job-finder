import type { Database } from "@job-finder/database/database-connection";
import {
  type ListingRead,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type {
  JevRequest,
  TypeSafeCallContext,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { vi } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { storeBank } from "./bank-state.ts";
import { addWaitingPosting, NOW } from "./listing-state.ts";

export const DAILY_CAP_DOLLARS = 5;
const MICRODOLLARS_PER_DOLLAR = 1_000_000;
const NOW_DAY_OF_MONTH = 11;
const ALLOWANCE =
  DAILY_CAP_DOLLARS * MICRODOLLARS_PER_DOLLAR * NOW_DAY_OF_MONTH;
export const AGENCY_DESCRIPTION = "Our client, a fintech, needs an engineer.";
export const EMPLOYER_DESCRIPTION = "Build the editor with our own team.";
export const AGENCY_FAILURE = "TypeSafe returned 500: Broken.";

// failing is the feature whose calls throw, or undefined for none. A
// probability replaces the fake's answer to the agency question.
export function typesafe(
  failing?: "agency_check" | "contract_check" | "location_check",
  probability?: number,
) {
  const asks = vi.fn<(request: JevRequest, feature: string) => void>();
  const createTypeSafeClient = vi.fn(
    (context: TypeSafeCallContext): TypeSafeClient => {
      const fake = createFakeTypeSafeClient(context);
      return {
        context,
        systemOne: {
          ask: (request, details) => {
            asks(request, details.feature);
            if (details.feature === failing) {
              return Promise.reject(new Error(AGENCY_FAILURE));
            }
            return probability === undefined ||
              details.feature !== "agency_check"
              ? fake.systemOne.ask(request, details)
              : Promise.resolve({
                  model: "jev-1.16.0",
                  answers: {
                    other_employer: { type: "noul", noul: probability },
                  },
                  usage: { input_tokens: 1000, output_tokens: 0 },
                });
          },
        },
      };
    },
  );
  return { createTypeSafeClient, asks };
}

export function agencyCalls(jev: ReturnType<typeof typesafe>) {
  return jev.asks.mock.calls.filter(
    ([, feature]) => feature === "agency_check",
  );
}

export function handlerWith(jev: ReturnType<typeof typesafe>) {
  return createFilterPosting({
    createTypeSafeClient: jev.createTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

// hasHome stores the fixture bank, so that the location is asked about.
export function addProfile(database: Database, hasHome = true): number {
  if (hasHome) {
    storeBank(database);
  }
  return insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  }).id;
}

export function readPosting(
  database: Database,
  overrides: Partial<ListingRead> = {},
): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: AGENCY_DESCRIPTION,
      industry: "Software",
      postedAt: undefined,
      ...overrides,
    },
    NOW.toISOString(),
  );
  return postingId;
}

export function marks(database: Database): unknown[] {
  return database
    .prepare("SELECT posting_id, is_agency FROM agency_check ORDER BY rowid")
    .all();
}

export function agencyModelCalls(database: Database): unknown[] {
  return database
    .prepare("SELECT * FROM model_call WHERE feature = 'agency_check'")
    .all();
}

export function verdictOutcomes(database: Database): string[] {
  return database
    .prepare("SELECT outcome FROM filter_verdict ORDER BY id")
    .all()
    .map((row) => String(row.outcome));
}

export function readTaskCount(database: Database): number {
  return (
    database
      .prepare(
        "SELECT count(*) AS n FROM task WHERE kind = 'deep_read_posting'",
      )
      .get() as { n: number }
  ).n;
}

export function spendAllowance(database: Database): void {
  recordModelCall(database, {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    inputTokens: 1,
    outputTokens: 1,
    costMicrodollars: ALLOWANCE,
    postingId: undefined,
    createdAt: NOW.toISOString(),
  });
}
