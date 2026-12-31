import type { Database } from "@job-finder/database/database-connection";
import { askContractQuestion } from "@job-finder/posting-filter/contract-check";
import { askForMark, type MarkContext } from "./posting-mark.ts";

export function decideContractMark(
  database: Database,
  now: Date,
  context: MarkContext,
): Promise<boolean | undefined> {
  return askForMark(database, now, context, {
    subject: "a contract",
    ask: (client, description) =>
      askContractQuestion(client, context.posting, description),
  });
}
