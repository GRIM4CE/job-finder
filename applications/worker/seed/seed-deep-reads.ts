import type { Database } from "@job-finder/database/database-connection";
import { queueDeepReadForPassedPosting } from "@job-finder/database/deep-read-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { hasFilteredVerdict } from "@job-finder/database/filter-verdict-queries";
import type { PostingRow } from "@job-finder/database/posting-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import {
  createFakeClaudeClient,
  fakePostingRead,
} from "@job-finder/anthropic-client/fake-claude-client";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { createDeepReadPosting } from "../deep-read-posting-handler.ts";
import { createReadSavedPosting } from "../read-saved-posting-handler.ts";
import { createSuggestSkillNames } from "../suggest-skill-names-handler.ts";
import {
  EVERY_ASK_PROVEN_COMPANY,
  PLATFORM_LINE,
  spelledAsReactJs,
} from "./seed-read-posting.ts";
import { OLDEST_SAVED_COMPANIES } from "./seed-saved-jobs.ts";

const DAILY_CAP_DOLLARS = 5;
// The company whose built resume has no grade.
export const NO_GRADE_COMPANY = "Pennyroyal Software";
// The companies whose postings show each state other than done. The last one
// has neither a read nor a task.
const OVER_BUDGET_COMPANY = "Harborline Software";
const FAILED_COMPANY = "Meridian Works";
const QUEUED_COMPANY = "Bellweather Apps";
const UNREAD_COMPANY = "Crestline Media";
// The companies whose cards show many technologies and a single one.
const MANY_TECHNOLOGIES_COMPANY = "Sablewood Systems";
const ONE_TECHNOLOGY_COMPANY = "Tallgrass Analytics";
// The jobs whose postings Opus has read again: two still in Saved, and the
// oldest, so that App quality has a judgment.
const SAVE_READ_COMPANIES: readonly string[] = [
  "Ivywood Labs",
  "Jasper Quay",
  ...OLDEST_SAVED_COMPANIES,
];

function createClientAnswering(
  answer: ReturnType<typeof fakePostingRead>,
): ClaudeClientFactory {
  return (context) => ({
    context,
    messages: {
      create: () =>
        Promise.resolve({
          stop_reason: "end_turn",
          content: [{ type: "text", text: JSON.stringify(answer) }],
          usage: { input_tokens: 2000, output_tokens: 500 },
        }),
    },
  });
}

const fakeReading = fakePostingRead("");
const PLATFORM_ASKS = [
  "Vue",
  "Kubernetes",
  "Playwright",
  "Terraform",
  "Webpack",
  "Kafka",
].map((name) => ({
  name,
  type: "technology" as const,
  label: "required" as const,
  quotes: [PLATFORM_LINE],
  skill: "technology",
}));

// Asks that fit no name on the skill list, each with the lines of the seeded
// descriptions that ask for it. A read keeps the lines its own posting holds.
const NAMELESS_ASKS = [
  {
    name: "design partnership",
    quotes: [
      "You will work with a designer and two engineers",
      "Plan each release with a product manager and a designer",
      "You will pair with the data team on charts",
    ],
  },
  {
    name: "release planning",
    quotes: ["ship every week", "Plan each release"],
  },
  {
    name: "end-to-end delivery",
    quotes: [
      "Own the sharing features from the first sketch to release",
      "Own the invoice flow from the first screen to the last",
    ],
  },
  { name: "peer review", quotes: ["Review pull requests and mentor the two"] },
].map(({ name, quotes }) => ({
  name,
  type: "experience" as const,
  label: "required" as const,
  quotes,
  skill: "other",
}));
// Saved jobs read once, so that the read in use is the one with those asks.
const NAMELESS_ASK_COMPANIES = [
  "Yarrow Software",
  "Evenfall Health",
  "Vesper Education",
  "Dunmore Learning",
  "Zephyr Maps",
];

// Asks no other saved job has, one of each group, so that Improve your resume
// has a small tile in all four. The job has no built resume.
const RARE_ASKS_COMPANY = "Willowmere Travel";
const RARE_ASKS = [
  { name: "Terraform", type: "technology", quotes: [PLATFORM_LINE] },
  {
    name: "data engineering and analytics",
    type: "experience",
    quotes: ["You will pair with the data team on charts"],
  },
  {
    name: "ownership and autonomy",
    type: "people",
    quotes: ["Own the invoice flow from the first screen to the last"],
  },
  {
    name: "degree or education",
    type: "experience",
    quotes: ["A degree in computer science is required"],
  },
].map(({ name, type, quotes }) => ({
  name,
  type: type as "technology" | "experience" | "people",
  label: "required" as const,
  quotes,
  skill: type === "technology" ? "technology" : name,
}));

function readingAnswering(answer: ReturnType<typeof fakePostingRead>) {
  return createDeepReadPosting({
    createClaudeClient: createClientAnswering(answer),
    createTypeSafeClient: createFakeTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

const readInFull = createDeepReadPosting({
  createClaudeClient: createFakeClaudeClient,
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: DAILY_CAP_DOLLARS,
});

const readOnSave = createReadSavedPosting({
  createClaudeClient: createFakeClaudeClient,
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: DAILY_CAP_DOLLARS,
});

const readWithNamelessAsks = readingAnswering({
  ...fakeReading,
  asks: [...fakeReading.asks, ...NAMELESS_ASKS],
});

const READS_BY_COMPANY = new Map([
  ...NAMELESS_ASK_COMPANIES.map(
    (company) => [company, readWithNamelessAsks] as const,
  ),
  [
    OVER_BUDGET_COMPANY,
    createDeepReadPosting({
      createClaudeClient: createFakeClaudeClient,
      createTypeSafeClient: createFakeTypeSafeClient,
      dailyCapDollars: 0,
    }),
  ],
  // Its answer has no ask, as for a posting that cannot be read.
  [FAILED_COMPANY, readingAnswering(fakePostingRead("Unreadable posting"))],
  [
    RARE_ASKS_COMPANY,
    readingAnswering({
      ...fakeReading,
      asks: [...fakeReading.asks, ...RARE_ASKS],
    }),
  ],
  [
    MANY_TECHNOLOGIES_COMPANY,
    readingAnswering({
      ...fakeReading,
      asks: [...fakeReading.asks, ...PLATFORM_ASKS],
    }),
  ],
  [
    ONE_TECHNOLOGY_COMPANY,
    readingAnswering({
      ...fakeReading,
      asks: fakeReading.asks.filter(
        (ask) => ask.skill !== "technology" || ask.name === "React",
      ),
    }),
  ],
]);

// Two jobs whose resumes show other ends of the grade. The bank proves every
// ask of the first, one of them by its dates. The second asks for nothing that
// weighs, so its resume has no grade.
const PROVEN_ASKS = new Set([
  "React",
  "design systems and component libraries",
  "professional experience",
  "mentoring",
]);
// Their quotes are the posting's own words.
const PROVEN_READ_ASKS = fakeReading.asks
  .filter((ask) => PROVEN_ASKS.has(ask.name))
  .map((ask) => ({ ...ask, quotes: ask.quotes.map(spelledAsReactJs) }));

function savingReadOf(asks: ReturnType<typeof fakePostingRead>["asks"]) {
  return createReadSavedPosting({
    createClaudeClient: createClientAnswering({
      ...fakePostingRead("", "save"),
      asks,
    }),
    createTypeSafeClient: createFakeTypeSafeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

const SAVE_READS_BY_COMPANY = new Map([
  ...SAVE_READ_COMPANIES.map((company) => [company, readOnSave] as const),
  [EVERY_ASK_PROVEN_COMPANY, savingReadOf(PROVEN_READ_ASKS)],
  [
    NO_GRADE_COMPANY,
    savingReadOf(fakeReading.asks.filter((ask) => ask.label === "mentioned")),
  ],
]);

// Puts the seeded postings that passed the filter through the handler, as the
// worker would have. The handler leaves out the dismissed one and
// those whose listing was never read, and marks the two-line one as too short.
export async function seedDeepReads(
  database: Database,
  postings: readonly PostingRow[],
): Promise<void> {
  const now = new Date();
  for (const { id, company } of postings) {
    if (hasFilteredVerdict(database, id) || company === UNREAD_COMPANY) {
      continue;
    }
    if (company === QUEUED_COMPANY) {
      if (!queueDeepReadForPassedPosting(database, id, now)) {
        throw new Error(
          `The seed queued no ${DEEP_READ_POSTING_TASK_KIND} task.`,
        );
      }
      continue;
    }
    const read = READS_BY_COMPANY.get(company) ?? readInFull;
    await read(database, now, { postingId: id });
    await SAVE_READS_BY_COMPANY.get(company)?.(database, now, {
      postingId: id,
    });
  }
}

// The weekly grouping of those asks, as the worker would have run it: the fake
// client makes one group of each name.
export const seedSkillNames = createSuggestSkillNames({
  createClaudeClient: createFakeClaudeClient,
  dailyCapDollars: DAILY_CAP_DOLLARS,
});
