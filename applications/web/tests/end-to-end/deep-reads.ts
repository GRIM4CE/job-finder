import {
  type AskKind,
  type AskLabel,
  type DeepReadKind,
  type DeepReadState,
  insertDeepRead,
  type Instruction,
  type Knockout,
  postingTextHash,
  type SaveReadFacts,
} from "@job-finder/database/deep-read-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertKnockoutCheck } from "@job-finder/database/knockout-check-queries";
import { findListing } from "@job-finder/database/listing-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";

type SeededAsk = {
  readonly name: string;
  readonly kind: AskKind;
  readonly label: AskLabel;
  readonly isOther?: boolean;
  readonly quotes?: readonly string[];
};

type SeededDeepRead = Partial<SaveReadFacts> & {
  readonly postingId: number;
  // "arrival" when left out.
  readonly kind?: DeepReadKind;
  // Done when left out.
  readonly state?: DeepReadState;
  readonly asks?: readonly SeededAsk[];
  readonly knockouts?: readonly Knockout[];
  readonly instructions?: readonly Instruction[];
  readonly isAiFocused?: boolean;
  readonly lastError?: string;
  readonly createdAt?: string;
  // The second model's check of the same text.
  readonly check?: KnockoutCheck;
};

function doneFieldsOf(read: SeededDeepRead) {
  return {
    frameworkLead: read.frameworkLead,
    jobGroup: read.jobGroup,
    cleanTitle: read.cleanTitle,
    isAiFocused: read.isAiFocused ?? false,
    knockouts: read.knockouts ?? [],
    instructions: read.instructions ?? [],
    asks: (read.asks ?? []).map((ask) => ({
      name: ask.name,
      isOther: ask.isOther ?? false,
      kind: ask.kind,
      label: ask.label,
      quotes: ask.quotes ?? [],
    })),
  };
}

// A read the worker would have stored, of the posting's description as it is.
export function addDeepRead(database: Database, read: SeededDeepRead): void {
  const description = findListing(database, read.postingId)?.description;
  const common = {
    postingId: read.postingId,
    kind: read.kind,
    model: "an-invented-model",
    skillListVersion: 1,
    textHash: postingTextHash(description ?? ""),
    createdAt: read.createdAt ?? new Date().toISOString(),
  };
  const state = read.state ?? "done";
  if (state === "done") {
    insertDeepRead(database, { ...common, state, ...doneFieldsOf(read) });
  } else if (state === "failed") {
    const lastError = read.lastError ?? "The job could not be read.";
    insertDeepRead(database, { ...common, state, lastError });
  } else {
    insertDeepRead(database, { ...common, state });
  }
  if (read.check !== undefined) {
    insertKnockoutCheck(database, { ...common, ...read.check });
  }
}
