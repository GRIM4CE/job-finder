import { CLEAR_NO_BELOW, type LocationAnswers } from "./location-questions.ts";
import type { RuleResult } from "./rule-result.ts";

// Only a clear no filters. An unsure answer passes, and so does a question that
// was not asked (record 0080).
export function checkLocation(answers: LocationAnswers): RuleResult {
  if (answers.countryAccepted < CLEAR_NO_BELOW) {
    return {
      outcome: "filtered",
      reason:
        "The listing does not take applicants who live in the home country.",
    };
  }
  if (
    answers.inPersonReachable !== undefined &&
    answers.inPersonReachable < CLEAR_NO_BELOW
  ) {
    return {
      outcome: "filtered",
      reason: "The job needs in-person work too far from the home city.",
    };
  }
  return {
    outcome: "pass",
    reason: "Nothing in the listing rules out applying from home.",
  };
}
