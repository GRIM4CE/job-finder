import type { Database } from "@job-finder/database/database-connection";
import type { PostingRow } from "@job-finder/database/posting-queries";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import type {
  TypeSafeClient,
  TypeSafeClientFactory,
} from "@job-finder/typesafe-client/typesafe-client";
import { errorMessage } from "@job-finder/utilities/error-message";

export type MarkContext = {
  readonly posting: Pick<PostingRow, "id" | "company" | "title">;
  readonly details: ListingDetails;
  readonly isBudgetIgnored: boolean;
  readonly dailyCapDollars: number;
  readonly createTypeSafeClient: TypeSafeClientFactory;
};

type MarkQuestion = {
  // Ends the log line: "for an agency".
  readonly subject: string;
  readonly ask: (
    client: TypeSafeClient,
    description: string,
  ) => Promise<boolean>;
};

// Undefined is no answer: nothing is stored, and the next filter_posting run
// checks again. It never throws, so a failed check cannot hold the verdicts
// back. Never call it inside a transaction: it waits on the network.
export async function askForMark(
  database: Database,
  now: Date,
  context: MarkContext,
  { subject, ask }: MarkQuestion,
): Promise<boolean | undefined> {
  const { posting, details } = context;
  const description = details.description ?? "";
  if (description.trim() === "") {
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
    return await ask(client, description);
  } catch (error) {
    console.error(
      `Job Finder worker could not check posting ${String(posting.id)} for ${subject}. ${errorMessage(error)}`,
    );
    return undefined;
  }
}
