import type {
  JevQuestion,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { isSureYes } from "./sure-answer.ts";

// The model is pinned, not the jev-latest alias, so an answer never changes
// under the cut-off.
export const CONTRACT_MODEL = "jev-1.16.0";

// Tried as it stands on real postings: change it only with a new trial.
export const CONTRACT_QUESTION: JevQuestion = {
  type: "noul",
  instructions:
    "Does the posting say that this job is a contract or temporary position?",
  criteria: {
    true: "The posting says the person is hired for a contract, a fixed number of months, freelance work, or as an independent contractor, including contract-to-hire.",
    false:
      "The posting describes a permanent or full-time employee position, or says nothing about the kind of employment. Words such as API contracts, government contracts, contractors the company also uses, or a legal note that this is no employment contract are about something else.",
  },
};

export type ContractPosting = {
  readonly company: string;
  readonly title: string;
};

export function contractRequestOf(
  posting: ContractPosting,
  description: string,
) {
  return {
    state: { company: posting.company, title: posting.title, description },
    questions: { contract_or_temporary: CONTRACT_QUESTION },
  };
}

// The posting's text is untrusted: it goes to Jev only as state.
export function askContractQuestion(
  client: TypeSafeClient,
  posting: ContractPosting,
  description: string,
): Promise<boolean> {
  return isSureYes(
    client,
    {
      feature: "contract_check",
      model: CONTRACT_MODEL,
      ...contractRequestOf(posting, description),
    },
    "contract_or_temporary",
  );
}
