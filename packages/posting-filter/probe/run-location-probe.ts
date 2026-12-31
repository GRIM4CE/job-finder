// Calls the live TypeSafe API, so no test or CI job runs it. Run it with `pnpm
// probe:location`. It exits with code 1 when any outcome differs.

import { readJevResponse } from "@job-finder/typesafe-client/ask-jev";
import { sendToTypeSafe } from "@job-finder/typesafe-client/typesafe-client";
import {
  LOCATION_MODEL,
  locationAnswersOf,
  locationRequestOf,
} from "../src/location-questions.ts";
import { checkLocation } from "../src/location-rule.ts";
import {
  PROBE_CASES,
  PROBE_HOME,
  type ProbeCase,
} from "./location-probe-cases.ts";

const FAILURE_STATUS = 1;
const PROBABILITY_DIGITS = 3;

async function probe(apiKey: string, probeCase: ProbeCase) {
  const request = locationRequestOf(PROBE_HOME, {
    locationText: probeCase.location,
    description: probeCase.description,
  });
  const body = await sendToTypeSafe(apiKey, {
    model: LOCATION_MODEL,
    ...request,
  });
  const { answers } = readJevResponse(body, Object.keys(request.questions));
  const probabilities = locationAnswersOf(answers);
  const { outcome } = checkLocation(probabilities);
  return { probabilities, outcome };
}

function probabilityText(probability: number | undefined): string {
  return probability === undefined
    ? "none"
    : probability.toFixed(PROBABILITY_DIGITS);
}

const apiKey = process.env.TYPESAFE_API_KEY?.trim();
if (apiKey === undefined || apiKey === "") {
  throw new Error(
    "TYPESAFE_API_KEY is not set. Add it to .env; see .env.example.",
  );
}

let isFailed = false;
for (const probeCase of PROBE_CASES) {
  const { probabilities, outcome } = await probe(apiKey, probeCase);
  const isMatch = outcome === probeCase.expected;
  isFailed ||= !isMatch;
  console.log(
    `${isMatch ? "ok  " : "FAIL"} ${probeCase.name}: country ${probabilityText(probabilities.countryAccepted)}, in person ${probabilityText(probabilities.inPersonReachable)}, ${outcome} (expected ${probeCase.expected})`,
  );
}
console.log(isFailed ? "The probe failed." : "The probe passed.");
process.exitCode = isFailed ? FAILURE_STATUS : 0;
