import type {
  JevQuestion,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { isSureYes } from "./sure-answer.ts";

// The model is pinned, not the jev-latest alias, so an answer never changes
// under the cut-off.
export const AGENCY_MODEL = "jev-1.16.0";

const AGENCY_INDUSTRIES: readonly string[] = [
  "staffing and recruiting",
  "staffing / recruiting",
];

export const OTHER_EMPLOYER_QUESTION: JevQuestion = {
  type: "noul",
  instructions:
    "Is `company` recruiting for a job at a different business, its client?",
  criteria: {
    true: "The person hired will work for a different business that `company` found candidates for, such as an unnamed client or a company described as 'they'.",
    false:
      "The person hired will work in `company`'s own team, on its own products, stores, or projects, including client projects that its own team delivers.",
  },
};

export type AgencyPosting = {
  readonly company: string;
  readonly title: string;
};

export type AgencyListing = {
  readonly industry: string | undefined;
  readonly description: string;
};

// Only the whole industry settles it: "Healthcare staffing" is an employer.
export function isAgencyIndustry(industry: string | undefined): boolean {
  return (
    industry !== undefined &&
    AGENCY_INDUSTRIES.includes(industry.trim().toLowerCase())
  );
}

export function agencyRequestOf(
  posting: AgencyPosting,
  listing: AgencyListing,
) {
  const industry = listing.industry?.trim() ?? "";
  return {
    state: {
      company: posting.company,
      title: posting.title,
      ...(industry === "" ? {} : { industry: listing.industry }),
      description: listing.description,
    },
    questions: { other_employer: OTHER_EMPLOYER_QUESTION },
  };
}

// The listing's text is untrusted: it goes to Jev only as state.
export function askAgencyQuestion(
  client: TypeSafeClient,
  posting: AgencyPosting,
  listing: AgencyListing,
): Promise<boolean> {
  return isSureYes(
    client,
    {
      feature: "agency_check",
      model: AGENCY_MODEL,
      ...agencyRequestOf(posting, listing),
    },
    "other_employer",
  );
}
