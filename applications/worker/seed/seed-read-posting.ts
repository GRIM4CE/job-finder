import { replaceBoardFits } from "@job-finder/database/board-fit-queries";
import type { Database } from "@job-finder/database/database-connection";
import {
  type FilterRule,
  insertFilterVerdict,
} from "@job-finder/database/filter-verdict-queries";
import {
  insertWaitingListing,
  markListingMissing,
  queueListingRead,
  recordListingError,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import {
  NO_ADDRESS_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import {
  insertPosting,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import {
  insertScore,
  type SummarySections,
} from "@job-finder/database/score-queries";
import { canonicalKey } from "@job-finder/utilities/canonical-key";
import { toCents } from "@job-finder/utilities/cents";
import { hoursAfter } from "@job-finder/utilities/moments";
import { daysAgo, hoursAgo } from "./seed-time.ts";

const HTTP_TOO_MANY = 429;
const FIRST_FIT_ID = 4_000_002;
const HIGH_SCORE = 80;
const MIDDLE_SCORE = 60;
const DEFAULT_MINIMUM_DOLLARS = 160_000;
const DEFAULT_MAXIMUM_DOLLARS = 190_000;
const FILTER_RULES: readonly FilterRule[] = ["closed", "salary", "location"];
const PASSING_REASONS: Readonly<Record<FilterRule, string>> = {
  closed: "The listing says the job is open.",
  salary: "The pay is at or above the minimum in the profile.",
  location: "The job can be done from the home country.",
};
const SCORE_REASONS = {
  high: {
    canDo: "Your recent work covers nearly everything the job asks for.",
    wantIt: "The product and the team match what you look for.",
    worthApplying: "It pays above your minimum and the stack is yours.",
  },
  middle: {
    canDo: "You cover most of what it asks, with a gap in one area.",
    wantIt: "Parts of the work match what you look for.",
    worthApplying: "Worth a look, but not the strongest fit this week.",
  },
  low: {
    canDo: "The job leans on skills that are not in your profile.",
    wantIt: "The work sits outside what you look for.",
    worthApplying: "A weak match, so the time is better spent elsewhere.",
  },
};

export type SeedScore = {
  readonly canDo: number;
  readonly wantIt: number;
  readonly worthApplying: number;
  readonly companyLabel?: string;
  // The summary's lines about the company. Left out, the job page has none.
  readonly theCompany?: readonly string[];
};

export type SeedFilteredRule = {
  readonly rule: FilterRule;
  readonly reason: string;
};

// A job on the company's board that fits an unread posting.
export type SeedBoardFit = {
  readonly title: string;
  readonly location: string | undefined;
  // Left out for a row with no time.
  readonly daysOld?: number;
};

export type ReadPostingSpec = {
  readonly company: string;
  readonly title: string;
  readonly location?: string;
  readonly hoursOld: number;
  readonly salaryMinimumDollars?: number;
  readonly salaryMaximumDollars?: number;
  readonly filteredRule?: SeedFilteredRule;
  readonly score?: SeedScore;
  readonly isListingMissing?: boolean;
  // The page's address, where it is not on the seed's own site.
  readonly address?: string;
  // What the last try of a missing listing ended with.
  readonly listingError?: string;
  // The jobs the look-up on companies' boards kept, newest first.
  readonly boardFits?: readonly SeedBoardFit[];
  // A try failed, and the next is this many hours ahead.
  readonly nextTryInHours?: number;
  // Another posting of the same job has the plain link.
  readonly isPostedAgain?: boolean;
  // The alert gave no link, so the page could not be asked for.
  readonly hasNoLink?: boolean;
  // Too little text to be read, so the posting is marked.
  readonly isDescriptionTooShort?: boolean;
  // A line the description ends with, that says the job is a contract.
  readonly contractLine?: string;
  // When the page was read, for a listing not read just now.
  readonly readAt?: string;
  // Read from the company's board, whose posted date is older than hoursOld.
  readonly companyBoard?: {
    readonly url: string;
    readonly postedHoursOld: number;
  };
};

type JobContent = {
  readonly industry: string;
  readonly description: string;
  readonly summary: string;
  readonly sections: SummarySections;
};

// The company whose built resume proves every ask.
export const EVERY_ASK_PROVEN_COMPANY = "Orchard Labs";

// Its posting spells React the other way from the bank, so that its resume
// shows a swap.
export function spelledAsReactJs(text: string): string {
  return text.replaceAll("React", "React.js");
}

// A line of the third description, for the card with many technologies.
export const PLATFORM_LINE =
  "The platform runs on Vue, Kubernetes, Playwright, Terraform, Webpack and Kafka.";

const JOB_CONTENTS: readonly JobContent[] = [
  {
    industry: "Software",
    description: [
      "About the team",
      "We build the editor and sharing features of a small product used by design teams in education.",
      "You will work with a designer and two engineers, and ship every week.",
      "What you will do",
      "- Build new editor features in React with TypeScript.",
      "- Own the sharing features from the first sketch to release.",
      "- Review pull requests and mentor the two engineers beside you.",
      "- Keep the editor fast on large documents.",
      "What you need",
      "- Five years of professional experience building web products is required.",
      "- Deep experience with React and its rendering model.",
      "- Strong TypeScript, including types for a shared component library.",
      "- Experience building accessible React interfaces.",
      "- Clear writing, because the team works across several offices.",
      "- A current license from the issuing authority is required for this work.",
      "- A legal status to work here is required.",
      "Nice to have",
      "- Familiarity with GraphQL.",
      "Our stack also includes Postgres, Redis and Docker.",
      "How to apply",
      "Put the word lighthouse at the top of your cover letter.",
    ].join("\n"),
    summary:
      "Own the editor and sharing features of a small product team end to end.",
    sections: {
      theJob: ["Own the editor and sharing features of a small product."],
      payAndBenefits: ["Health insurance", "A home office budget"],
    },
  },
  {
    industry: "Healthcare",
    description: [
      "About the work",
      "We help clinics schedule visits and share records with their patients.",
      "The team is moving the patient screens to a new design system.",
      "What you will do",
      "- Rebuild the scheduling screens in React on the new design system.",
      "- Make every form accessible to people who use assistive technology.",
      "- Write tests for the screens you build.",
      "- Plan each release with a product manager and a designer.",
      "What you need",
      "- Five years of professional experience building web products is required.",
      "- TypeScript in production.",
      "- Experience with design systems and shared components.",
      "- A degree in computer science is required.",
      "Nice to have",
      "- Experience in healthcare or other regulated software.",
      "- Familiarity with GraphQL.",
      "Our stack also includes Postgres, Redis and Docker.",
      "How to apply",
      "Send your resume and a short note about a form you are proud of.",
      "Message our recruiter on a private chat app and send your bank card details before the first call.",
    ].join("\n"),
    summary:
      "Rebuild the patient scheduling screens on a new design system, with a focus on accessibility.",
    sections: {
      theJob: [
        "Rebuild the patient scheduling screens on a new design system.",
      ],
      payAndBenefits: ["Four weeks of paid leave", "Stock options"],
    },
  },
  {
    industry: "Financial technology",
    description: [
      "About the work",
      "Small businesses use our dashboards to see cash flow and send invoices.",
      "You will pair with the data team on charts and own the invoice flow.",
      "What you will do",
      "- Build cash flow dashboards in React with TypeScript.",
      "- Own the invoice flow from the first screen to the last.",
      "- Make data-heavy screens fast to load and easy to read.",
      "- Review pull requests and mentor newer engineers.",
      "What you need",
      "- Five years of professional experience building web products is required.",
      "- Experience with Next.js and data-heavy screens.",
      "- Testing that catches money mistakes before customers do.",
      "- A current license from the issuing authority is required for this work.",
      "- A degree in computer science is required.",
      "- An approval by an authority is required before the first day.",
      "Nice to have",
      "- Experience with charting libraries such as D3 or Chart.js.",
      "- A background in payments.",
      "Our stack also includes Postgres, Redis and Docker.",
      PLATFORM_LINE,
      "How to apply",
      "Put the word lighthouse at the top of your cover letter.",
    ].join("\n"),
    summary:
      "Build cash flow dashboards and the invoice flow for small business owners.",
    sections: {
      theJob: ["Build cash flow dashboards and own the invoice flow."],
      payAndBenefits: ["Yearly learning budget", "Retirement matching"],
    },
  },
];

const TWO_LINE_DESCRIPTION = [
  "A developer to work on the screens of a booking product.",
  "Apply through the link.",
].join("\n");

function contentFor(company: string): JobContent {
  const content = JOB_CONTENTS[company.length % JOB_CONTENTS.length];
  if (content === undefined) {
    throw new Error("The seed has no job content.");
  }
  return company === EVERY_ASK_PROVEN_COMPANY
    ? { ...content, description: spelledAsReactJs(content.description) }
    : content;
}

function reasonsFor(score: SeedScore) {
  if (score.worthApplying >= HIGH_SCORE) {
    return SCORE_REASONS.high;
  }
  return score.worthApplying >= MIDDLE_SCORE
    ? SCORE_REASONS.middle
    : SCORE_REASONS.low;
}

function addressFor(key: string): string {
  return `https://jobs.example.com/${key.replaceAll(/[^a-z0-9]+/g, "-")}`;
}

function insertVerdicts(
  database: Database,
  postingId: number,
  profileVersionId: number,
  filteredRule: SeedFilteredRule | undefined,
): void {
  for (const rule of FILTER_RULES) {
    const isFiltered = filteredRule?.rule === rule;
    insertFilterVerdict(database, {
      postingId,
      profileVersionId,
      rule,
      outcome: isFiltered ? "filtered" : "pass",
      reason: isFiltered ? filteredRule.reason : PASSING_REASONS[rule],
      createdAt: new Date().toISOString(),
    });
  }
}

function descriptionFor(spec: ReadPostingSpec, content: JobContent): string {
  if (spec.isDescriptionTooShort === true) {
    return TWO_LINE_DESCRIPTION;
  }
  return spec.contractLine === undefined
    ? content.description
    : `${content.description}\n${spec.contractLine}`;
}

function saveRead(
  database: Database,
  postingId: number,
  spec: ReadPostingSpec,
): void {
  const content = contentFor(spec.company);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: spec.filteredRule?.rule !== "closed",
      locationText: spec.location,
      salaryMinimumCents: toCents(
        spec.salaryMinimumDollars ?? DEFAULT_MINIMUM_DOLLARS,
      ),
      salaryMaximumCents: toCents(
        spec.salaryMaximumDollars ?? DEFAULT_MAXIMUM_DOLLARS,
      ),
      salaryPeriod: "year",
      salaryCurrency: "USD",
      description: descriptionFor(spec, content),
      industry: content.industry,
      postedAt: hoursAgo(spec.companyBoard?.postedHoursOld ?? spec.hoursOld),
    },
    spec.readAt ?? new Date().toISOString(),
  );
  if (spec.companyBoard !== undefined) {
    database
      .prepare("UPDATE listing SET company_board_url = ? WHERE posting_id = ?")
      .run(spec.companyBoard.url, postingId);
  }
}

function insertSeedScore(
  database: Database,
  postingId: number,
  profileVersionId: number,
  score: SeedScore,
  company: string,
): void {
  const content = contentFor(company);
  insertScore(database, {
    postingId,
    profileVersionId,
    ...score,
    reasons: reasonsFor(score),
    summary: content.summary,
    summarySections: { ...content.sections, theCompany: score.theCompany },
    basis: "full_description",
    model: "claude-opus-5-6",
    createdAt: new Date().toISOString(),
  });
}

// False for a posting whose page the seed reads. Otherwise its listing is left
// waiting for a next try, or missing.
function seedUnreadListing(
  database: Database,
  postingId: number,
  spec: ReadPostingSpec,
): boolean {
  if (spec.nextTryInHours !== undefined) {
    const now = new Date();
    const nextTry = hoursAfter(now, spec.nextTryInHours);
    const refused = siteAnsweredMessage(HTTP_TOO_MANY);
    recordListingError(database, postingId, refused);
    queueListingRead(database, postingId, nextTry, now);
    return true;
  }
  if (spec.isListingMissing !== true) {
    return false;
  }
  markListingMissing(
    database,
    postingId,
    spec.hasNoLink === true
      ? NO_ADDRESS_MESSAGE
      : (spec.listingError ?? "No reader could read the page."),
  );
  return true;
}

function addressOf(spec: ReadPostingSpec, key: string): string | undefined {
  if (spec.hasNoLink === true) {
    return undefined;
  }
  return spec.isPostedAgain === true
    ? `${addressFor(key)}-again`
    : (spec.address ?? addressFor(key));
}

// Each at an invented address on a Greenhouse host, under the company's name.
function seedBoardFits(
  database: Database,
  postingId: number,
  { company, boardFits = [] }: ReadPostingSpec,
): void {
  const account = company.toLowerCase().replaceAll(/[^a-z0-9]+/g, "");
  const jobs = `https://boards.greenhouse.io/${account}/jobs`;
  const fits = boardFits.map(({ title, location, daysOld }, index) => ({
    url: `${jobs}/${String(FIRST_FIT_ID + index)}`,
    title,
    company,
    location,
    firstSeenAt: daysOld === undefined ? undefined : daysAgo(daysOld),
  }));
  replaceBoardFits(database, postingId, fits, new Date());
}

// saveListingRead queues a filter task for each posting. The seed writes the
// verdicts itself, so the caller finishes those tasks.
export function seedReadPosting(
  database: Database,
  profileVersionId: number,
  spec: ReadPostingSpec,
): PostingRow {
  const key = canonicalKey(spec.company, spec.title);
  const posting = insertPosting(database, {
    canonicalKey: key,
    title: spec.title,
    company: spec.company,
    location: spec.location,
    url: addressOf(spec, key),
    firstSeenAt: hoursAgo(spec.hoursOld + 1),
    lastSeenAt: hoursAgo(0),
  });
  insertWaitingListing(database, posting.id, new Date().toISOString());
  if (seedUnreadListing(database, posting.id, spec)) {
    seedBoardFits(database, posting.id, spec);
    return posting;
  }
  saveRead(database, posting.id, spec);
  insertVerdicts(database, posting.id, profileVersionId, spec.filteredRule);
  if (spec.score !== undefined) {
    insertSeedScore(
      database,
      posting.id,
      profileVersionId,
      spec.score,
      spec.company,
    );
  }
  return posting;
}
