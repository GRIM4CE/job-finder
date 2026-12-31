import {
  type AskKind,
  type AskLabel,
  type AskRow,
  type DeepReadState,
  findPostingRead,
  insertDeepRead,
  type Knockout,
  type PostingRead,
} from "@job-finder/database/deep-read-queries";
import type { Database } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { knockoutWarningsOf } from "@job-finder/posting-reading/knockout-warnings";
import { describe, expect, test } from "vitest";
import { asksStateOf } from "../asks-state.ts";

const AT = "2026-12-11T12:00:00.000Z";
const DESCRIPTION = [
  "- Build editor features in React. Mentor two engineers.",
  "- Deep React experience is a must.",
].join("\n");

function ask(name: string, label: AskLabel, kind: AskKind): AskRow {
  return {
    id: 1,
    deep_read_id: 1,
    position: 0,
    name,
    is_other: 0,
    kind,
    label,
    quotes: "[]",
  };
}

function readIn(
  state: DeepReadState,
  asks: readonly AskRow[] = [],
): PostingRead {
  return {
    latest: {
      id: 1,
      posting_id: 1,
      kind: "arrival",
      state,
      model: "a-model",
      skill_list_version: 1,
      text_hash: "a-hash",
      is_ai_focused: null,
      knockouts: null,
      instructions: null,
      last_error: null,
      framework_lead: null,
      job_group: null,
      clean_title: null,
      created_at: AT,
    },
    asks,
  };
}

const MIXED = [
  ask("GraphQL", "preferred", "technology"),
  ask("mentoring", "required", "people"),
  ask("React", "critical", "technology"),
  ask("Postgres", "mentioned", "technology"),
  ask("TypeScript", "required", "technology"),
  ask("ui implementation", "critical", "duty"),
  ask("domain experience", "mentioned", "duty"),
];

function addPosting(database: Database): number {
  return insertPosting(database, {
    canonicalKey: "northwind|engineer",
    title: "Engineer",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: AT,
    lastSeenAt: AT,
  }).id;
}

function readOfPosting(postingId: number) {
  return {
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash: "a-hash",
    createdAt: AT,
  };
}

describe("asksStateOf, with a read in use", () => {
  test("gives Critical, Required and Preferred rows, with their tags in the order of the read, and the mentioned names", () => {
    expect(
      asksStateOf({
        read: readIn("done", MIXED),
        isWaiting: false,
        description: "",
      }),
    ).toEqual({
      kind: "asks",
      rows: [
        {
          label: "Critical",
          tags: [
            { name: "React", kind: "technology", lines: [] },
            { name: "UI implementation", kind: "skill", lines: [] },
          ],
        },
        {
          label: "Required",
          tags: [
            { name: "Mentoring", kind: "skill", lines: [] },
            { name: "TypeScript", kind: "technology", lines: [] },
          ],
        },
        {
          label: "Preferred",
          tags: [{ name: "GraphQL", kind: "technology", lines: [] }],
        },
      ],
      mentioned: ["Postgres", "Domain experience"],
    });
  });

  test("gives each tag the posting's lines behind its quotes", () => {
    const react = {
      ...ask("React", "critical", "technology"),
      quotes: JSON.stringify(["in React", "React experience"]),
    };

    expect(
      asksStateOf({
        read: readIn("done", [react]),
        isWaiting: false,
        description: DESCRIPTION,
      }),
    ).toMatchObject({
      rows: [
        {
          tags: [
            {
              name: "React",
              lines: [
                "Build editor features in React.",
                "Deep React experience is a must.",
              ],
            },
          ],
        },
      ],
    });
  });

  test("leaves out a row with no ask, and gives no mentioned name when there is none", () => {
    expect(
      asksStateOf({
        read: readIn("done", [ask("React", "preferred", "technology")]),
        isWaiting: false,
        description: "",
      }),
    ).toEqual({
      kind: "asks",
      rows: [
        {
          label: "Preferred",
          tags: [{ name: "React", kind: "technology", lines: [] }],
        },
      ],
      mentioned: [],
    });
  });

  test("gives no row for a read with nothing but mentioned asks", () => {
    expect(
      asksStateOf({
        read: readIn("done", [ask("React", "mentioned", "technology")]),
        isWaiting: false,
        description: "",
      }),
    ).toEqual({ kind: "asks", rows: [], mentioned: ["React"] });
  });

  test("wins over a newer failed read, as findPostingRead returns it", () => {
    const database = openTestDatabase();
    const id = addPosting(database);
    const common = readOfPosting(id);
    insertDeepRead(database, {
      ...common,
      state: "done",
      isAiFocused: false,
      knockouts: [],
      instructions: [],
      asks: [
        {
          name: "React",
          isOther: false,
          kind: "technology",
          label: "required",
          quotes: ["in React"],
        },
      ],
    });
    insertDeepRead(database, { ...common, state: "failed", lastError: "Why." });

    const state = asksStateOf({
      read: findPostingRead(database, id),
      isWaiting: false,
      description: DESCRIPTION,
    });
    database.close();

    expect(state).toEqual({
      kind: "asks",
      rows: [
        {
          label: "Required",
          tags: [
            {
              name: "React",
              kind: "technology",
              lines: ["Build editor features in React."],
            },
          ],
        },
      ],
      mentioned: [],
    });
  });

  test("wins over an open task", () => {
    expect(
      asksStateOf({
        read: readIn("done", MIXED),
        isWaiting: true,
        description: "",
      })?.kind,
    ).toBe("asks");
  });
});

describe("asksStateOf, with no read in use", () => {
  test.each([
    ["no read", undefined],
    ["a failed read", readIn("failed")],
    ["a skipped read", readIn("over_budget")],
  ])("says Waiting to be read, with %s and an open task", (_name, read) => {
    expect(asksStateOf({ read, isWaiting: true, description: "" })).toEqual({
      kind: "message",
      text: "Waiting to be read.",
      isBad: false,
      canRetry: false,
    });
  });

  test("says the read was skipped when the newest read is over_budget", () => {
    expect(
      asksStateOf({
        read: readIn("over_budget"),
        isWaiting: false,
        description: "",
      }),
    ).toEqual({
      kind: "message",
      text: "Skipped: over the model budget.",
      isBad: false,
      canRetry: true,
    });
  });

  test("says in the bad color that the job could not be read when the newest read failed", () => {
    expect(
      asksStateOf({
        read: readIn("failed"),
        isWaiting: false,
        description: "",
      }),
    ).toEqual({
      kind: "message",
      text: "The job could not be read.",
      isBad: true,
      canRetry: true,
    });
  });

  // The rows a retried read of a skipped job leaves when the worker stops
  // partway for the third time.
  test("gives the failed line with Retry when a failed read is newer than a skipped one", () => {
    const database = openTestDatabase();
    const postingId = addPosting(database);
    const common = readOfPosting(postingId);
    insertDeepRead(database, { ...common, state: "over_budget" });
    insertDeepRead(database, { ...common, state: "failed", lastError: "Why." });

    const state = asksStateOf({
      read: findPostingRead(database, postingId),
      isWaiting: false,
      description: "",
    });
    database.close();

    expect(state).toEqual({
      kind: "message",
      text: "The job could not be read.",
      isBad: true,
      canRetry: true,
    });
  });

  test("gives no card with no read and no open task", () => {
    expect(
      asksStateOf({ read: undefined, isWaiting: false, description: "" }),
    ).toBeUndefined();
  });
});

const LICENSE: Knockout = {
  kind: "other",
  asked: "harbor pilot license",
  minimumYears: null,
  quote: "Deep React experience",
};
const YEARS: Knockout = {
  kind: "years",
  asked: "6 years",
  minimumYears: 6,
  quote: "Mentor two engineers",
};
const DEGREE: Knockout = {
  kind: "degree",
  asked: "nursing degree",
  minimumYears: null,
  quote: "Build editor features",
};
const REPLACED = [
  ask("professional experience", "required", "duty"),
  ask("degree or education", "mentioned", "duty"),
];
const CONDITION_FACTS = { yearsOfExperience: 8, degreeAreas: undefined };

// A done read with these asks and knockouts, and what they come to.
function stateWith(
  knockouts: readonly Knockout[],
  asks: readonly AskRow[],
  description = DESCRIPTION,
) {
  const read = readIn("done", asks);
  return asksStateOf({
    read: {
      ...read,
      latest: { ...read.latest, knockouts: JSON.stringify(knockouts) },
    },
    isWaiting: false,
    description,
    conditions: knockoutWarningsOf(knockouts, undefined, CONDITION_FACTS),
  });
}

describe("asksStateOf, with conditions", () => {
  test("puts the met conditions, then the warnings, at the end of Required, each with its line", () => {
    const react = ask("React", "required", "technology");

    expect(stateWith([LICENSE, YEARS, DEGREE], [react])).toEqual({
      kind: "asks",
      rows: [
        {
          label: "Required",
          tags: [
            { name: "React", kind: "technology", lines: [] },
            {
              name: "6+ years",
              kind: "condition",
              lines: ["Mentor two engineers."],
            },
            {
              name: "Harbor pilot license",
              kind: "warning",
              lines: ["Deep React experience is a must."],
            },
            {
              name: "Nursing degree",
              kind: "warning",
              lines: ["Build editor features in React."],
            },
          ],
        },
      ],
      mentioned: [],
    });
  });

  test("makes the Required row for them alone, after Critical and before Preferred", () => {
    const state = stateWith(
      [LICENSE],
      [
        ask("GraphQL", "preferred", "technology"),
        ask("React", "critical", "technology"),
      ],
    );

    expect(state).toMatchObject({
      rows: [
        { label: "Critical" },
        { label: "Required", tags: [{ name: "Harbor pilot license" }] },
        { label: "Preferred" },
      ],
    });
  });

  test("leaves out the two asks a years and a degree item replace", () => {
    expect(stateWith([YEARS, DEGREE], REPLACED)).toMatchObject({
      rows: [{ tags: [{ name: "6+ years" }, { name: "Nursing degree" }] }],
      mentioned: [],
    });
  });

  test("keeps both asks when the read has no item of their kind", () => {
    expect(stateWith([LICENSE], REPLACED)).toMatchObject({
      rows: [
        {
          tags: [
            { name: "Professional experience" },
            { name: "Harbor pilot license" },
          ],
        },
      ],
      mentioned: ["Degree or education"],
    });
  });
});
