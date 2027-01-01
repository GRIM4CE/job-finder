import type { DeepReadKind } from "@job-finder/database/deep-read-queries";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import { wordsAsWritten } from "@job-finder/utilities/text-checks";
import type {
  ClaudeCallContext,
  ClaudeClient,
  ClaudeMessage,
} from "./claude-client.ts";
import { fakeBoardSort } from "./fake-board-sort.ts";
import { joinedText } from "./message-content.ts";

export const FAKE_LISTING_DESCRIPTION = [
  "A hand-made job description for tests.",
  "About the role",
  "The team builds the scheduling product of an invented company, and it releases small changes often.",
  "What you will do",
  "- Build and run the services behind the booking screens, together with a designer.",
  "- Plan each piece of work with the people who answer questions from customers.",
  "- Look after releases, and write down what you learned when something goes wrong.",
  "- Help newer teammates find their way around the code and the habits of the team.",
  "What you need",
  "- Experience building web products that many people use every day.",
  "- Care for plain writing, because most decisions are made in short written notes.",
  "- Patience for old code, and the judgment to know when it is worth replacing.",
].join("\n");

const LISTING_READING_ANSWER = {
  isJobListing: true,
  isOpen: true,
  locationText: "Remote, United States",
  salaryMinimum: 120_000,
  salaryMaximum: 150_000,
  salaryPeriod: "year",
  salaryCurrency: "USD",
  description: FAKE_LISTING_DESCRIPTION,
  industry: "Software",
  title: "Platform Engineer",
  company: "Kestrel Works",
};

// A page with these words is no job listing, so its read ends missing at once.
const NO_LISTING_WORDS = "This page holds no job";

const SCORING_ANSWER = {
  ruledOut: [],
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: {
    canDo: "The job asks for what the owner has done for years.",
    wantIt: "The work and the setting match what the owner wants.",
    worthApplying: "A strong match that is worth the time to apply.",
  },
  summary:
    "Own the editor and sharing features end to end in a small product team.",
  companyLabel: null,
  summarySections: {
    theCompany: [],
    theJob: ["Own the editor and sharing features of a small product team."],
    payAndBenefits: ["$120,000 to $150,000 a year", "Health insurance"],
  },
};

// Each quote is a sentence of the seed's descriptions; the reader drops what a
// description does not hold.
function fakeAsk(
  name: string,
  type: "technology" | "experience" | "people",
  label: "required" | "preferred" | "mentioned",
  quotes: readonly string[],
) {
  const skill = type === "technology" ? "technology" : name;
  return { name, type, label, quotes, skill };
}

const STACK_QUOTE = "Our stack also includes Postgres, Redis and Docker";
const FAKE_ASKS = [
  fakeAsk("React", "technology", "required", [
    "in React",
    "Deep experience with React",
  ]),
  fakeAsk("TypeScript", "technology", "required", [
    "with TypeScript",
    "Strong TypeScript",
    "TypeScript in production",
  ]),
  fakeAsk("design systems and component libraries", "experience", "required", [
    "types for a shared component library",
    "Experience with design systems and shared components",
    "to a new design system",
    "on the new design system",
  ]),
  fakeAsk("accessibility", "experience", "required", [
    "building accessible React interfaces",
    "accessible to people who use assistive technology",
  ]),
  fakeAsk("mentoring", "people", "required", [
    "mentor the two engineers beside you",
    "mentor newer engineers",
  ]),
  fakeAsk("communication", "people", "required", ["Clear writing"]),
  fakeAsk("testing", "experience", "required", [
    "Write tests for the screens you build",
    "Testing that catches money mistakes",
  ]),
  fakeAsk("performance", "experience", "required", [
    "Keep the editor fast on large documents",
    "fast to load and easy to read",
  ]),
  fakeAsk("professional experience", "experience", "required", [
    "Five years of professional experience building web products",
  ]),
  fakeAsk("Next.js", "technology", "required", ["Experience with Next.js"]),
  fakeAsk("GraphQL", "technology", "preferred", ["Familiarity with GraphQL"]),
  fakeAsk("data visualization", "experience", "preferred", [
    "Experience with charting libraries",
  ]),
  fakeAsk("D3", "technology", "preferred", ["such as D3"]),
  fakeAsk("Chart.js", "technology", "preferred", ["D3 or Chart.js"]),
  fakeAsk("domain experience", "experience", "preferred", [
    "Experience in healthcare or other regulated software",
    "A background in payments",
  ]),
  fakeAsk("Postgres", "technology", "mentioned", [STACK_QUOTE]),
  fakeAsk("Redis", "technology", "mentioned", [STACK_QUOTE]),
  fakeAsk("Docker", "technology", "mentioned", [STACK_QUOTE]),
];
const FAKE_KNOCKOUTS = [
  {
    kind: "years",
    requirement: "5 years",
    years: 5,
    quote:
      "Five years of professional experience building web products is required",
  },
  {
    kind: "degree",
    requirement: "CS degree",
    years: 0,
    quote: "A degree in computer science is required",
  },
  {
    kind: "other",
    requirement: "current license",
    years: 0,
    quote:
      "A current license from the issuing authority is required for this work",
  },
  {
    kind: "other",
    requirement: "legal status to work here",
    years: 0,
    quote: "A legal status to work here is required",
  },
];
const FAKE_DIRECTIONS = [
  "Put the word lighthouse at the top of your cover letter",
  "Send your resume and a short note about a form you are proud of",
];
const FAKE_SHADY_REQUESTS = [
  "Message our recruiter on a private chat app and send your bank card details before the first call",
];
// A description with these words gives no ask, so that its read fails.
const UNREADABLE = "Unreadable posting";

// The description's lines that are not blank, between the title and company and
// the closing tag.
function descriptionLines(userText: string): string[] {
  const [, ...afterHeading] = userText
    .replace(/\n<\/posting>$/, "")
    .split("\n\n");
  return afterHeading
    .join("\n")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

// What a save read answers besides.
const SAVE_READ_FACTS = {
  framework_lead: "react",
  job_group: "senior_frontend",
  clean_title: "Senior Frontend Engineer",
};

function arrivalRead(userText: string) {
  const isUnreadable = userText.includes(UNREADABLE);
  return {
    asks: isUnreadable
      ? []
      : [
          fakeAsk("frontend development", "experience", "required", [
            descriptionLines(userText)[0] ?? "",
          ]),
          ...FAKE_ASKS,
        ],
    knockouts: isUnreadable ? [] : FAKE_KNOCKOUTS,
    cares_about_ai: false,
    apply_directions: isUnreadable ? [] : FAKE_DIRECTIONS,
    shady_requests: isUnreadable ? [] : FAKE_SHADY_REQUESTS,
  };
}

// A save read has one must-have more, from the description's last line.
export function fakePostingRead(
  userText: string,
  kind: DeepReadKind = "arrival",
) {
  const read = arrivalRead(userText);
  if (kind === "arrival") {
    return read;
  }
  const lastLine = descriptionLines(userText).at(-1) ?? "";
  const oneMore = fakeAsk("problem solving", "people", "required", [lastLine]);
  return {
    ...read,
    ...SAVE_READ_FACTS,
    asks: read.asks.length === 0 ? [] : [...read.asks, oneMore],
  };
}

// An entry's two lines begin "1. posting 4: a name".
const SENT_ENTRY = /^(\d+)\. posting (\d+): (.*)$/gm;

// The entries with the same name from two or more postings make one group of
// that name.
export function fakeSkillNames(userText: string) {
  const entries = [...userText.matchAll(SENT_ENTRY)].map(
    ([, entry, posting, name]) => ({ entry: Number(entry), posting, name }),
  );
  const groups = [...Map.groupBy(entries, ({ name }) => name)]
    .filter(([, same]) => new Set(same.map(({ posting }) => posting)).size > 1)
    .map(([name, same]) => ({
      name,
      meaning: "an invented meaning",
      entries: same.map(({ entry }) => entry),
    }));
  return { groups, covered: [] };
}

// The words of a fixture's bullet that the fake grader takes for each ask.
const FAKE_GRADES = [
  ["mentoring", "Led a team", "full"],
  ["design systems and component libraries", "design system", "full"],
  ["performance", "page weight", "full"],
  ["testing", "end-to-end suite", "full"],
  ["performance", "video feed", "soft"],
  ["communication", "Led a team", "soft"],
  ["accessibility", "components", "touches"],
] as const;

// The lines that begin "1. ", as the number and what follows it.
function numberedLines(text: string) {
  return [...text.matchAll(/^(\d+)\. (.*)$/gm)].map(([, number, words]) => ({
    number: Number(number),
    words,
  }));
}

const FILTER_ROW = /^\((?:kind|industry)\) /;

// The filters whose name the posting's title, company or text holds.
export function fakeFilterMatches(userText: string) {
  const [filters = "", posting = ""] = userText.split("<posting>\n");
  const text = posting.toLowerCase();
  return {
    filters: numberedLines(filters)
      .filter(({ words = "" }) =>
        text.includes(words.replace(FILTER_ROW, "").toLowerCase()),
      )
      .map(({ number }) => number),
  };
}

// Every pair of an ask and a bullet sent that the table has, and no other.
export function fakeBulletGrades(userText: string) {
  const [asks, bullets] = userText.split("\nBULLETS\n").map(numberedLines);
  const matches = asks.flatMap((ask) =>
    bullets.flatMap((bullet) =>
      FAKE_GRADES.filter(
        ([name, words]) => name === ask.words && bullet.words.includes(words),
      ).map(([, words, match]) => ({
        ask: ask.number,
        bullet: bullet.number,
        match,
        reason: `The line holds "${words}".`,
      })),
    ),
  );
  return { matches };
}

// A word of six letters or more.
const LONG_WORD = /(?<![\p{L}\p{N}])\p{L}{6,}(?![\p{L}\p{N}])/gu;

// A comment on the first bullet, and one for the posting's first long word that
// nothing after the posting holds, left out when there is none.
export function fakeResumeReview(userText: string) {
  const [posting, resume = ""] = userText.split("\n</posting>");
  const keyword = posting
    .replace("<posting>\n", "")
    .match(LONG_WORD)
    ?.find((word) => wordsAsWritten(resume, word) === undefined);
  const weakFit = {
    kind: "weak_fit",
    about: "bullet",
    bullet: 1,
    keyword: null,
    note: "The first bullet says little about what this posting asks for.",
  };
  const missing = keyword && {
    kind: "missing_keyword",
    about: "keyword",
    bullet: null,
    keyword,
    note: `The posting asks for "${keyword}", which the resume does not say.`,
  };
  return { comments: missing ? [weakFit, missing] : [weakFit] };
}

type FakeAnswer = {
  readonly answer: unknown;
  readonly inputTokens: number;
  readonly outputTokens: number;
};

// Invented roles, none of them among the seed's picks or dismissed roles.
const ROLE_ANSWER = {
  roles: [
    {
      name: "Product engineer",
      why: "You planned a checkout rebuild with product and design and shipped it end to end.",
    },
    {
      name: "Growth engineer",
      why: "You ran experiments on the sign-up flow and measured what each change did.",
    },
    {
      name: "Developer experience engineer",
      why: "You built the shared tooling that other teams used to ship their screens.",
    },
    {
      name: "Full stack engineer",
      why: "You wrote the services behind the screens you built.",
    },
    {
      name: "Accessibility engineer",
      why: "You made a component library work with a keyboard and a screen reader.",
    },
    {
      name: "AI engineer",
      why: "You added a model-written summary to a product that people use daily.",
    },
  ],
};

// The usage costs 450 microdollars on claude-haiku-5-5 and 32,000 on
// claude-opus-5-6. A posting's reads are answered from what they were sent.
const ANSWERS: Readonly<Partial<Record<ModelCallFeature, FakeAnswer>>> = {
  listing_reading: {
    answer: LISTING_READING_ANSWER,
    inputTokens: 2000,
    outputTokens: 500,
  },
  scoring: { answer: SCORING_ANSWER, inputTokens: 3000, outputTokens: 1000 },
  role_suggestion: {
    answer: ROLE_ANSWER,
    inputTokens: 3000,
    outputTokens: 1000,
  },
};

// The other features answered from what they were sent, each at the usage of a
// score.
const ANSWERS_FROM_TEXT: Readonly<
  Partial<Record<ModelCallFeature, (userText: string) => unknown>>
> = {
  deep_read_on_save: (userText) => fakePostingRead(userText, "save"),
  bullet_grading: fakeBulletGrades,
  resume_review: fakeResumeReview,
  profile_filtering: fakeFilterMatches,
  skill_name_grouping: fakeSkillNames,
  board_sorting: fakeBoardSort,
};

function fakeAnswerOf(
  feature: ModelCallFeature,
  userText: string,
): FakeAnswer | undefined {
  if (feature === "deep_read") {
    return {
      answer: fakePostingRead(userText),
      inputTokens: 2000,
      outputTokens: 500,
    };
  }
  const answerOf = ANSWERS_FROM_TEXT[feature];
  if (answerOf !== undefined) {
    return {
      answer: answerOf(userText),
      inputTokens: 3000,
      outputTokens: 1000,
    };
  }
  const answer = ANSWERS[feature];
  return feature === "listing_reading" && userText.includes(NO_LISTING_WORDS)
    ? answer && {
        ...answer,
        answer: { ...LISTING_READING_ANSWER, isJobListing: false },
      }
    : answer;
}

// The usage of a request with cached text, unlike any answer's own, so that a
// test can tell the two apart.
const CACHED_USAGE = {
  input_tokens: 500,
  cache_creation_input_tokens: 0,
  cache_read_input_tokens: 2500,
};

// For tests and local development. It never calls Anthropic and needs no key,
// and it throws for a feature it has no answer for.
export function createFakeClaudeClient(
  context: ClaudeCallContext,
): ClaudeClient {
  return {
    context,
    messages: {
      create(params, { feature }) {
        const { content } = params.messages[0];
        const isCached = typeof content !== "string";
        const fake = fakeAnswerOf(feature, joinedText(content));
        if (fake === undefined) {
          return Promise.reject(
            new Error(
              `The fake Claude client has no answer for the feature "${feature}".`,
            ),
          );
        }
        return Promise.resolve({
          stop_reason: "end_turn",
          content: [{ type: "text", text: JSON.stringify(fake.answer) }],
          usage: {
            ...(isCached ? CACHED_USAGE : { input_tokens: fake.inputTokens }),
            output_tokens: fake.outputTokens,
          },
        } satisfies ClaudeMessage);
      },
    },
  };
}
