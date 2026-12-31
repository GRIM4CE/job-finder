import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { isObject } from "@job-finder/utilities/type-checks";
import type {
  JevRequest,
  TypeSafeCallContext,
  TypeSafeClient,
} from "./typesafe-client.ts";

type FakeAnswers = {
  readonly applicant_country_accepted: number;
  readonly in_person_reachable: number;
};

const GERMANY_ONLY: FakeAnswers = {
  applicant_country_accepted: 0.05,
  in_person_reachable: 0.9,
};
const REMOTE_UNITED_STATES: FakeAnswers = {
  applicant_country_accepted: 0.95,
  in_person_reachable: 0.95,
};
const OTHERWISE: FakeAnswers = {
  applicant_country_accepted: 0.9,
  in_person_reachable: 0.9,
};

const FAKE_MODEL = "jev-1.16.0";
// Its usage, which costs 42 microdollars on jev-1.16.0.
const FAKE_INPUT_TOKENS = 1000;
const FAKE_OUTPUT_TOKENS = 0;

function locationOf(state: unknown): unknown {
  if (!isObject(state) || !isObject(state.listing)) {
    return undefined;
  }
  return state.listing.location;
}

function answersFor(location: unknown): FakeAnswers {
  if (location === "Germany only") {
    return GERMANY_ONLY;
  }
  if (location === "Remote, United States") {
    return REMOTE_UNITED_STATES;
  }
  return OTHERWISE;
}

const SURE = 0.95;
const UNLIKELY = 0.05;

function descriptionOf(state: unknown): unknown {
  return isObject(state) ? state.description : undefined;
}

// A yes when the description holds the words, in any letter case, to the one
// question of the check.
function descriptionAnswerTo(questionId: string, words: string) {
  return (request: JevRequest): Record<string, unknown> => {
    const description = descriptionOf(request.state);
    const isHeld =
      typeof description === "string" &&
      description.toLowerCase().includes(words);
    return Object.fromEntries(
      Object.keys(request.questions).map((id) => {
        if (id !== questionId) {
          throw new Error(
            `The fake TypeSafe client has no answer for "${id}".`,
          );
        }
        return [id, { type: "noul", noul: isHeld ? SURE : UNLIKELY }];
      }),
    );
  };
}

// Each knockout question is a yes when its text holds its words.
const KNOCKOUT_WORDS: Readonly<
  Record<string, { readonly text: "asked" | "posting"; readonly words: string }>
> = {
  vetted: { text: "posting", words: "approval by an authority" },
  degree: { text: "posting", words: "degree required" },
  years: { text: "posting", words: "years of experience" },
  right: { text: "asked", words: "legal status" },
  home: { text: "asked", words: "legal status" },
  granted: { text: "asked", words: "approval" },
  vetting: { text: "asked", words: "approval" },
};

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function knockoutTextsOf(state: unknown) {
  const { posting, requirement } = isObject(state) ? state : {};
  const asked = isObject(requirement) ? requirement.asked : undefined;
  return { posting: textOf(posting), asked: textOf(asked) };
}

function knockoutAnswerTo(request: JevRequest): Record<string, unknown> {
  const texts = knockoutTextsOf(request.state);
  return Object.fromEntries(
    Object.keys(request.questions).map((id) => {
      if (!Object.hasOwn(KNOCKOUT_WORDS, id)) {
        throw new Error(`The fake TypeSafe client has no answer for "${id}".`);
      }
      const { text, words } = KNOCKOUT_WORDS[id];
      const isHeld = texts[text].toLowerCase().includes(words);
      return [id, { type: "noul", noul: isHeld ? SURE : UNLIKELY }];
    }),
  );
}

function answerTo(request: JevRequest): Record<string, unknown> {
  const answers = answersFor(locationOf(request.state));
  const reply: Record<string, unknown> = {};
  for (const id of Object.keys(request.questions)) {
    if (!Object.hasOwn(answers, id)) {
      throw new Error(`The fake TypeSafe client has no answer for "${id}".`);
    }
    reply[id] = { type: "noul", noul: answers[id as keyof FakeAnswers] };
  }
  return reply;
}

const ANSWERERS: Readonly<
  Partial<
    Record<ModelCallFeature, (request: JevRequest) => Record<string, unknown>>
  >
> = {
  location_check: answerTo,
  agency_check: descriptionAnswerTo("other_employer", "our client"),
  contract_check: descriptionAnswerTo(
    "contract_or_temporary",
    "month contract",
  ),
  knockout_check: knockoutAnswerTo,
};

// For tests and local development. It never calls TypeSafe and needs no key,
// and it throws for a feature it has no answer for.
export function createFakeTypeSafeClient(
  context: TypeSafeCallContext,
): TypeSafeClient {
  return {
    context,
    systemOne: {
      ask(request, { feature }) {
        const answer = ANSWERERS[feature];
        if (answer === undefined) {
          return Promise.reject(
            new Error(
              `The fake TypeSafe client has no answer for the feature "${feature}".`,
            ),
          );
        }
        return Promise.resolve({
          model: FAKE_MODEL,
          answers: answer(request),
          usage: {
            input_tokens: FAKE_INPUT_TOKENS,
            output_tokens: FAKE_OUTPUT_TOKENS,
          },
        });
      },
    },
  };
}
