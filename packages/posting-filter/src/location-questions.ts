import type { OwnerHome } from "@job-finder/portfolio-client/owner-home";
import { askJev } from "@job-finder/typesafe-client/ask-jev";
import type {
  JevQuestion,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { trimmedText } from "@job-finder/utilities/text-checks";

// Jev answers these questions, and location-rule.ts decides from the
// probabilities alone (record 0080). The model is pinned, not the jev-latest
// alias, so an answer never changes under the rule.
export const LOCATION_MODEL = "jev-1.16.0";

// Anything at or above this passes, an unsure answer included.
export const CLEAR_NO_BELOW = 0.3;

export const APPLICANT_COUNTRY_QUESTION: JevQuestion = {
  type: "noul",
  instructions: "Does `listing` take applicants who live in `home.country`?",
  criteria: {
    true: "The listing is open to applicants in `home.country`: it names `home.country` or a region that contains it, or it puts no limit on where applicants live.",
    false:
      "The listing takes only applicants who live in countries or regions that leave out `home.country`, such as a remote role open only to residents of Brazil for someone who lives in Japan.",
  },
};

export const IN_PERSON_QUESTION: JevQuestion = {
  type: "noul",
  instructions:
    "Could someone who lives in `home.city`, `home.region`, `home.country` do the in-person work in `listing` without moving?",
  criteria: {
    true: "The job can be done fully remotely, including when remote is only an option, or the office it asks people to work from is within a daily commute of `home.city`.",
    false:
      "The job asks for regular work at an office too far from `home.city` to commute to each day, such as a hybrid role three days a week at an office in another state or country, and the listing offers no remote option.",
  },
};

export type LocationListing = {
  readonly locationText: string | undefined;
  readonly description: string | undefined;
};

// inPersonReachable is undefined when it was not asked.
export type LocationAnswers = {
  readonly countryAccepted: number;
  readonly inPersonReachable: number | undefined;
};

function present(
  fields: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).filter(
      (field): field is [string, string] => field[1] !== undefined,
    ),
  );
}

function stateOf(home: OwnerHome, listing: LocationListing) {
  return {
    home: present(home),
    listing: present({
      location: trimmedText(listing.locationText),
      description: trimmedText(listing.description),
    }),
  };
}

export type LocationRequest = {
  readonly state: ReturnType<typeof stateOf>;
  readonly questions: Readonly<Record<string, JevQuestion>>;
};

// The listing's text is untrusted (record 0004): it goes to Jev only as state.
export function locationRequestOf(
  home: OwnerHome,
  listing: LocationListing,
): LocationRequest {
  const questions: Record<string, JevQuestion> = {
    applicant_country_accepted: APPLICANT_COUNTRY_QUESTION,
  };
  if (home.city !== undefined) {
    questions.in_person_reachable = IN_PERSON_QUESTION;
  }
  return { state: stateOf(home, listing), questions };
}

export function locationAnswersOf(
  answers: Readonly<Record<string, number>>,
): LocationAnswers {
  const reachable: number | undefined = answers.in_person_reachable;
  return {
    countryAccepted: answers.applicant_country_accepted,
    inPersonReachable: reachable,
  };
}

export async function askLocationQuestions(
  client: TypeSafeClient,
  home: OwnerHome,
  listing: LocationListing,
): Promise<LocationAnswers> {
  const { answers } = await askJev(client, {
    feature: "location_check",
    model: LOCATION_MODEL,
    ...locationRequestOf(home, listing),
  });
  return locationAnswersOf(answers);
}
