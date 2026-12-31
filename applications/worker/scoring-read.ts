import type { Database } from "@job-finder/database/database-connection";
import {
  type AskLabel,
  type AskRow,
  findPostingRead,
  knockoutsOf,
} from "@job-finder/database/deep-read-queries";
import { checkOf } from "@job-finder/database/knockout-check-queries";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import {
  knockoutWarningsOf,
  ownerFactsOf,
} from "@job-finder/posting-reading/knockout-warnings";
import type { ScoringRead } from "@job-finder/posting-scoring/scoring-read-text";

function unique(texts: readonly string[]): string[] {
  return [...new Set(texts)];
}

// In the order of the labels given, then of the read.
function technologiesLabeled(
  asks: readonly AskRow[],
  labels: readonly AskLabel[],
): string[] {
  return unique(
    labels.flatMap((label) =>
      asks
        .filter((ask) => ask.kind === "technology" && ask.label === label)
        .map((ask) => ask.name),
    ),
  );
}

// What the score is told of the posting's read, with the warnings as the job
// page words them. Undefined without a finished read.
export function scoringReadOf(
  database: Database,
  postingId: number,
  now: Date,
): ScoringRead | undefined {
  const read = findPostingRead(database, postingId);
  if (read?.latest.state !== "done") {
    return undefined;
  }
  const knockouts = knockoutsOf(read.latest);
  const { warnings, settled } = knockoutWarningsOf(
    knockouts,
    checkOf(database, read.latest),
    ownerFactsOf(readNewestBank(database), now),
  );
  return {
    required: technologiesLabeled(read.asks, ["critical", "required"]),
    preferred: technologiesLabeled(read.asks, ["preferred"]),
    mentioned: technologiesLabeled(read.asks, ["mentioned"]),
    mustHave: unique(
      knockouts
        .filter(({ kind }) => kind === "years" || kind === "degree")
        .map(({ asked }) => asked),
    ),
    notSettled: unique(warnings.map(({ text }) => text)),
    settled: unique(settled.map(({ asked }) => asked)),
  };
}
