import type {
  Knockout,
  KnockoutKind,
} from "@job-finder/database/deep-read-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import type { OwnerHome } from "@job-finder/portfolio-client/owner-home";
import { askJev } from "@job-finder/typesafe-client/ask-jev";
import type {
  JevQuestion,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";

// The model is pinned, not the jev-latest alias, so an answer never changes
// under the cut-offs.
export const KNOCKOUT_MODEL = "jev-1.16.0";

// An answer of YES_FROM or more is a yes, and one under NO_BELOW is a no.
const YES_FROM = 0.7;
const NO_BELOW = 0.3;

// The wording is as tested on real postings (record 0085). Do not reword it
// without testing it again.
export const ITEM_QUESTIONS = {
  right: {
    type: "noul",
    instructions:
      "Is `requirement.asked` about a person's legal right to live or work in a country?",
    criteria: {
      true: "It is about the person's legal status in a country or their permission to work there.",
      false:
        "It is about something else, such as an approval, a license or a skill.",
    },
  },
  granted: {
    type: "noul",
    instructions:
      "Does `requirement.asked` name an approval, vetting, license or certificate?",
    criteria: {
      true: "It names something an authority grants after checking or testing the person.",
      false:
        "It names only a legal status in a country or permission to work there.",
    },
  },
  home: {
    type: "noul",
    instructions: "Is `requirement` about the country `home.country`?",
    criteria: {
      true: "It names `home.country`, or the job is in `home.country` and no other country is named.",
      false: "It names a different country.",
    },
  },
  vetting: {
    type: "noul",
    instructions:
      "Is `requirement.asked` a government's vetting of the person?",
    criteria: {
      true: "It is a government's decision that the person can be trusted, or its investigation of their background.",
      false:
        "It is something else, such as a professional license, a certificate, a legal status or permission to work.",
    },
  },
} as const satisfies Readonly<Record<string, JevQuestion>>;

export const POSTING_QUESTIONS = {
  vetted: {
    type: "noul",
    instructions:
      "Does `posting` say the person hired must pass a government's vetting of them, or be able to?",
    criteria: {
      true: "The posting asks for a government's decision that the person can be trusted, or its investigation of their background, held already or to be obtained.",
      false:
        "The posting asks for no government vetting, says none is needed, or lists it only as a bonus. Permission to work in the country is not vetting, and neither is a check the company runs on new hires.",
    },
  },
  degree: {
    type: "noul",
    instructions:
      "Does `posting` require a college degree, with no other experience accepted in its place?",
    criteria: {
      true: "A degree is required, and the posting does not say that experience can stand in for it.",
      false:
        "No degree is required, it is only preferred, or the posting accepts equivalent experience.",
    },
  },
  years: {
    type: "noul",
    instructions:
      "Does `posting` state a minimum number of years of experience?",
    criteria: {
      true: "The posting gives a number of years of experience the applicant should have.",
      false: "The posting gives no number of years of experience.",
    },
  },
} as const satisfies Readonly<Record<string, JevQuestion>>;

// A city or region that is not known is left out.
export type Home = OwnerHome & { readonly country: string };

// The answers about one `other` item, by its place in the read. With no home
// only vetting is asked.
export type ItemAnswers = {
  readonly position: number;
  readonly right?: number;
  readonly granted?: number;
  readonly home?: number;
  readonly vetting: number;
};

export type PostingAnswers = Readonly<
  Record<keyof typeof POSTING_QUESTIONS, number>
>;

function isYes(answer: number | undefined): boolean {
  return answer !== undefined && answer >= YES_FROM;
}

function isNo(answer: number | undefined): boolean {
  return answer !== undefined && answer < NO_BELOW;
}

function isSettled({ right, home, granted, vetting }: ItemAnswers): boolean {
  return isYes(right) && isYes(home) && isNo(granted) && !isYes(vetting);
}

// The rule on the answers. A kind is added only when no item of the read
// already speaks for it.
export function knockoutCheckOf({
  knockouts,
  items,
  posting,
}: {
  readonly knockouts: readonly Knockout[];
  readonly items: readonly ItemAnswers[];
  readonly posting: PostingAnswers;
}): KnockoutCheck {
  const isListed = (kind: KnockoutKind) =>
    knockouts.some((knockout) => knockout.kind === kind);
  const found: Readonly<Record<KnockoutKind, boolean>> = {
    other:
      isYes(posting.vetted) && !items.some(({ vetting }) => isYes(vetting)),
    degree: isYes(posting.degree) && !isListed("degree"),
    years: isYes(posting.years) && !isListed("years"),
  };
  return {
    kinds: (["other", "degree", "years"] as const).filter(
      (kind) => found[kind],
    ),
    settled: items.filter(isSettled).map(({ position }) => position),
  };
}

function ask<QuestionId extends string>(
  client: TypeSafeClient,
  state: unknown,
  questions: Readonly<Record<QuestionId, JevQuestion>>,
) {
  return askJev(client, {
    feature: "knockout_check",
    model: KNOCKOUT_MODEL,
    state,
    questions,
  });
}

async function askItem(
  client: TypeSafeClient,
  { asked, quote }: Knockout,
  home: Home | undefined,
): Promise<Omit<ItemAnswers, "position">> {
  const requirement = { asked, words_in_posting: quote };
  if (home === undefined) {
    const { vetting } = ITEM_QUESTIONS;
    return (await ask(client, { requirement }, { vetting })).answers;
  }
  return (await ask(client, { home, requirement }, ITEM_QUESTIONS)).answers;
}

// The posting's text and the item's words are untrusted (record 0004): they go
// to Jev only as state, and code acts only on the numbers.
export async function checkKnockouts(
  client: TypeSafeClient,
  {
    knockouts,
    description,
    home,
  }: {
    readonly knockouts: readonly Knockout[];
    readonly description: string;
    readonly home: Home | undefined;
  },
): Promise<KnockoutCheck> {
  const { answers } = await ask(
    client,
    { posting: description },
    POSTING_QUESTIONS,
  );
  const items: ItemAnswers[] = [];
  for (const [position, knockout] of knockouts.entries()) {
    if (knockout.kind === "other") {
      items.push({ position, ...(await askItem(client, knockout, home)) });
    }
  }
  return knockoutCheckOf({ knockouts, items, posting: answers });
}
