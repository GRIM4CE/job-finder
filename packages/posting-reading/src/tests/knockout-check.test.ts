import type { Database } from "@job-finder/database/database-connection";
import type { Knockout } from "@job-finder/database/deep-read-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type {
  JevRequest,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  checkKnockouts,
  type ItemAnswers,
  ITEM_QUESTIONS,
  KNOCKOUT_MODEL,
  knockoutCheckOf,
  POSTING_QUESTIONS,
  type PostingAnswers,
} from "../knockout-check.ts";
import { knockoutWarningsOf, type OwnerFacts } from "../knockout-warnings.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const HOME = { city: "Lanternby", region: "Westmere", country: "Freedonia" };
const NO_FACTS: OwnerFacts = {
  yearsOfExperience: undefined,
  degreeAreas: undefined,
};
const SURE = 0.95;
const UNLIKELY = 0.05;
const NOTHING_FOUND: PostingAnswers = {
  vetted: UNLIKELY,
  degree: UNLIKELY,
  years: UNLIKELY,
};
const ALL_FOUND: PostingAnswers = { vetted: SURE, degree: SURE, years: SURE };

function other(asked: string): Knockout {
  return {
    kind: "other",
    asked,
    minimumYears: null,
    quote: `${asked} is a must.`,
  };
}

const APPROVAL = other("approval by an authority");
const STATUS = other("a legal status to work here");
const LICENSE = other("harbor pilot license");

function quotedWarning({ quote }: Knockout, text: string) {
  return { kind: "other", text, quote };
}

const APPROVAL_WARNING = quotedWarning(APPROVAL, "Approval by an authority");
const STATUS_WARNING = quotedWarning(STATUS, "A legal status to work here");
const LICENSE_WARNING = quotedWarning(LICENSE, "Harbor pilot license");
const VETTING_WARNING = {
  kind: "other",
  text: "Government vetting",
  quote: null,
};

type Answers = Omit<ItemAnswers, "position">;

const AN_APPROVAL: Answers = {
  right: UNLIKELY,
  granted: SURE,
  home: SURE,
  vetting: SURE,
};
const A_STATUS_AT_HOME: Answers = {
  right: SURE,
  granted: UNLIKELY,
  home: SURE,
  vetting: UNLIKELY,
};
const A_STATUS_ELSEWHERE: Answers = { ...A_STATUS_AT_HOME, home: UNLIKELY };
const A_LICENSE: Answers = {
  right: UNLIKELY,
  granted: SURE,
  home: SURE,
  vetting: UNLIKELY,
};

// What the page would say of a read with these items and these answers.
function outcomeOf(
  items: readonly (readonly [Knockout, Answers])[],
  posting = NOTHING_FOUND,
) {
  const knockouts = items.map(([knockout]) => knockout);
  const check = knockoutCheckOf({
    knockouts,
    items: items.map(([, answers], position) => ({ position, ...answers })),
    posting,
  });
  return knockoutWarningsOf(knockouts, check, NO_FACTS);
}

describe("knockoutCheckOf with knockoutWarningsOf", () => {
  test("warns for an approval alone", () => {
    expect(outcomeOf([[APPROVAL, AN_APPROVAL]])).toEqual({
      warnings: [APPROVAL_WARNING],
      settled: [],
    });
  });

  test("gives one warning for an approval beside a legal status at home, and meets the status", () => {
    expect(
      outcomeOf([
        [APPROVAL, AN_APPROVAL],
        [STATUS, A_STATUS_AT_HOME],
      ]),
    ).toEqual({ warnings: [APPROVAL_WARNING], settled: [STATUS] });
  });

  test("adds an approval the read missed beside a license's own warning", () => {
    expect(
      outcomeOf([[LICENSE, A_LICENSE]], { ...NOTHING_FOUND, vetted: SURE })
        .warnings,
    ).toEqual([LICENSE_WARNING, VETTING_WARNING]);
  });

  test("does not warn twice for an approval the read lists", () => {
    expect(
      outcomeOf([[APPROVAL, AN_APPROVAL]], {
        ...NOTHING_FOUND,
        vetted: SURE,
      }).warnings,
    ).toEqual([APPROVAL_WARNING]);
  });

  test("never settles an item that is vetting, whatever the other answers say", () => {
    expect(
      outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, vetting: SURE }]]),
    ).toEqual({ warnings: [STATUS_WARNING], settled: [] });
  });

  test("settles nothing with no home, and warns for every item", () => {
    expect(
      outcomeOf([
        [STATUS, { vetting: UNLIKELY }],
        [LICENSE, { vetting: UNLIKELY }],
      ]),
    ).toEqual({ warnings: [STATUS_WARNING, LICENSE_WARNING], settled: [] });
  });

  test("warns for a legal status in another country and for a license", () => {
    expect(
      outcomeOf([
        [STATUS, A_STATUS_ELSEWHERE],
        [LICENSE, A_LICENSE],
      ]),
    ).toEqual({ warnings: [STATUS_WARNING, LICENSE_WARNING], settled: [] });
  });

  test("puts what only the check found after the read's warnings, in one order", () => {
    expect(outcomeOf([[LICENSE, A_LICENSE]], ALL_FOUND).warnings).toEqual([
      LICENSE_WARNING,
      VETTING_WARNING,
      { kind: "degree", text: "Degree", quote: null },
      { kind: "years", text: "Years of experience", quote: null },
    ]);
  });

  test.each([
    ["degree", "Nursing degree", null],
    ["years", "12+ years", 12],
  ] as const)(
    "adds no warning of its own for %s that the read lists",
    (kind, text, minimumYears) => {
      const knockout: Knockout = {
        kind,
        asked: "Nursing degree",
        minimumYears,
        quote: "We ask for it.",
      };

      expect(
        outcomeOf([[knockout, { vetting: UNLIKELY }]], {
          ...NOTHING_FOUND,
          [kind]: SURE,
        }).warnings,
      ).toEqual([{ kind, text, quote: "We ask for it." }]);
    },
  );

  test("takes 0.7 as a yes and 0.69 as not one", () => {
    const posting = (answer: number) => ({
      vetted: answer,
      degree: answer,
      years: answer,
    });

    expect(outcomeOf([], posting(0.69)).warnings).toEqual([]);
    expect(outcomeOf([], posting(0.7)).warnings).toHaveLength(3);
    for (const id of ["right", "home"] as const) {
      expect(
        outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, [id]: 0.69 }]]).settled,
      ).toEqual([]);
      expect(
        outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, [id]: 0.7 }]]).settled,
      ).toEqual([STATUS]);
    }
    expect(
      outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, vetting: 0.69 }]]).settled,
    ).toEqual([STATUS]);
    expect(
      outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, vetting: 0.7 }]]).settled,
    ).toEqual([]);
  });

  test("takes 0.29 as a no and 0.3 as not one", () => {
    expect(
      outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, granted: 0.29 }]]).settled,
    ).toEqual([STATUS]);
    expect(
      outcomeOf([[STATUS, { ...A_STATUS_AT_HOME, granted: 0.3 }]]).settled,
    ).toEqual([]);
  });
});

describe("checkKnockouts", () => {
  let database: Database;

  beforeEach(() => {
    database = openTestDatabase();
  });

  afterEach(() => {
    database.close();
  });

  // Answers no to everything, and keeps what it was asked.
  function recordingClient() {
    const sent: { request: JevRequest; feature: string }[] = [];
    const client: TypeSafeClient = {
      context: { database, now: NOW, postingId: undefined },
      systemOne: {
        ask(request, { feature }) {
          sent.push({ request, feature });
          const answers = Object.fromEntries(
            Object.keys(request.questions).map((id) => [
              id,
              { noul: UNLIKELY },
            ]),
          );
          return Promise.resolve({
            model: KNOCKOUT_MODEL,
            answers,
            usage: { input_tokens: 1000, output_tokens: 0 },
          });
        },
      },
    };
    return { client, sent };
  }

  const YEARS: Knockout = {
    kind: "years",
    asked: "3 years",
    minimumYears: 3,
    quote: "Three years at sea.",
  };
  const KNOCKOUTS = [YEARS, STATUS];
  const DESCRIPTION = "An invented posting.";
  const REQUIREMENT = {
    asked: STATUS.asked,
    words_in_posting: STATUS.quote,
  };

  test("asks about the posting once and about each other item, with the home, the words and the description alone", async () => {
    const { client, sent } = recordingClient();

    await checkKnockouts(client, {
      knockouts: KNOCKOUTS,
      description: DESCRIPTION,
      home: HOME,
    });

    expect(sent).toEqual([
      {
        feature: "knockout_check",
        request: {
          model: "jev-1.16.0",
          state: { posting: DESCRIPTION },
          questions: POSTING_QUESTIONS,
        },
      },
      {
        feature: "knockout_check",
        request: {
          model: "jev-1.16.0",
          state: { home: HOME, requirement: REQUIREMENT },
          questions: ITEM_QUESTIONS,
        },
      },
    ]);
  });

  test("with no home leaves it out and asks only about vetting", async () => {
    const { client, sent } = recordingClient();

    const check = await checkKnockouts(client, {
      knockouts: KNOCKOUTS,
      description: DESCRIPTION,
      home: undefined,
    });

    expect(sent[1].request.state).toEqual({ requirement: REQUIREMENT });
    expect(sent[1].request.questions).toEqual({
      vetting: ITEM_QUESTIONS.vetting,
    });
    expect(check).toEqual({ kinds: [], settled: [] });
  });
});
