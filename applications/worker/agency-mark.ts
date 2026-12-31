import type { Database } from "@job-finder/database/database-connection";
import type { PostingRow } from "@job-finder/database/posting-queries";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import {
  askAgencyQuestion,
  isAgencyIndustry,
} from "@job-finder/posting-filter/agency-check";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { errorMessage } from "@job-finder/utilities/error-message";

type AgencyContext = {
  readonly posting: Pick<PostingRow, "id" | "company" | "title">;
  readonly details: ListingDetails;
  readonly isBudgetIgnored: boolean;
  readonly dailyCapDollars: number;
  readonly createTypeSafeClient: TypeSafeClientFactory;
};

// Undefined is no answer: nothing is stored, and the next filter_posting run
// checks again. It never throws, so a failed check cannot hold the verdicts
// back. Never call it inside a transaction: it waits on the network.
export async function decideAgencyMark(
  database: Database,
  now: Date,
  context: AgencyContext,
): Promise<boolean | undefined> {
  const { posting, details } = context;
  if (isAgencyIndustry(details.industry)) {
    return true;
  }
  const description = details.description?.trim() ?? "";
  if (description === "") {
    return undefined;
  }
  try {
    if (isCallOverBudget(database, now, context)) {
      return undefined;
    }
    const client = context.createTypeSafeClient({
      database,
      now,
      postingId: posting.id,
    });
    return await askAgencyQuestion(client, posting, {
      industry: details.industry,
      description: details.description ?? "",
    });
  } catch (error) {
    console.error(
      `Job Finder worker could not check posting ${String(posting.id)} for an agency. ${errorMessage(error)}`,
    );
    return undefined;
  }
}
