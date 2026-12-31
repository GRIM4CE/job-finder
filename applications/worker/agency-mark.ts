import type { Database } from "@job-finder/database/database-connection";
import {
  askAgencyQuestion,
  isAgencyIndustry,
} from "@job-finder/posting-filter/agency-check";
import { askForMark, type MarkContext } from "./posting-mark.ts";

// An industry that settles it takes no call.
export async function decideAgencyMark(
  database: Database,
  now: Date,
  context: MarkContext,
): Promise<boolean | undefined> {
  const { posting, details } = context;
  if (isAgencyIndustry(details.industry)) {
    return true;
  }
  return askForMark(database, now, context, {
    subject: "an agency",
    ask: (client, description) =>
      askAgencyQuestion(client, posting, {
        industry: details.industry,
        description,
      }),
  });
}
