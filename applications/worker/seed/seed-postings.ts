import {
  insertAgencyMark,
  setCompanyAgency,
} from "@job-finder/database/agency-queries";
import type { Database } from "@job-finder/database/database-connection";
import type { PostingRow } from "@job-finder/database/posting-queries";
import { claimDueTask, completeTask } from "@job-finder/database/task-queries";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import {
  OVER_BUDGET_SKIP_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import {
  type ReadPostingSpec,
  type SeedBoardFit,
  seedReadPosting,
} from "./seed-read-posting.ts";
import { daysAgo, HOURS_PER_DAY } from "./seed-time.ts";

const REMOTE = "Remote, United States";
const HTTP_TOO_MANY = 429;
const LINKEDIN_JOBS = "https://www.linkedin.com/jobs/view";

const MATCHES: readonly ReadPostingSpec[] = [
  {
    company: "Northwind Labs",
    title: "Senior Frontend Engineer",
    location: REMOTE,
    hoursOld: 3,
    score: {
      canDo: 94,
      wantIt: 88,
      worthApplying: 92,
      companyLabel: "Cash flow software for small businesses",
      theCompany: [
        "Cash flow dashboards and invoicing software for small businesses",
        "Founded in 2015, with about 60 people",
        "Customers include bakeries, repair shops and design studios",
      ],
    },
    // Posted 12 days ago, and on Search because its alert is new.
    companyBoard: {
      url: "https://boards.greenhouse.io/northwindlabs/jobs/4000001",
      postedHoursOld: 288,
    },
  },
  {
    company: "Harborline Software",
    title: "Product Engineer",
    location: REMOTE,
    hoursOld: 7,
    score: {
      canDo: 88,
      wantIt: 82,
      worthApplying: 85,
      companyLabel: "Clinic software",
      theCompany: ["Scheduling and record sharing software for health clinics"],
    },
  },
  {
    company: "Meridian Works",
    title: "Design Engineer",
    location: "New York, NY (hybrid)",
    hoursOld: 12,
    score: { canDo: 80, wantIt: 70, worthApplying: 74 },
  },
  {
    company: "Sablewood Systems",
    title: "Staff Frontend Engineer",
    location: REMOTE,
    hoursOld: 20,
    score: { canDo: 84, wantIt: 79, worthApplying: 81 },
  },
  {
    company: "Tallgrass Analytics",
    title: "UI Engineer",
    location: REMOTE,
    hoursOld: 31,
    score: { canDo: 70, wantIt: 62, worthApplying: 66 },
  },
  {
    company: "Opaline Health",
    title: "Full Stack Engineer",
    location: REMOTE,
    hoursOld: 41,
    score: { canDo: 66, wantIt: 60, worthApplying: 63 },
  },
  {
    company: "Wrenfield Digital",
    title: "Frontend Developer",
    location: REMOTE,
    hoursOld: 8,
    score: { canDo: 68, wantIt: 61, worthApplying: 64 },
    isDescriptionTooShort: true,
  },
];

const LOW_SCORES: readonly ReadPostingSpec[] = [
  {
    company: "Fenwick Freight",
    title: "Web Engineer",
    location: REMOTE,
    hoursOld: 9,
    score: { canDo: 52, wantIt: 44, worthApplying: 48 },
  },
  {
    company: "Gantry Banking Technology",
    title: "Frontend Developer",
    location: "Chicago, IL",
    hoursOld: 15,
    score: { canDo: 40, wantIt: 31, worthApplying: 35 },
  },
  {
    company: "Lowell Printing",
    title: "Senior UI Engineer",
    location: REMOTE,
    hoursOld: 26,
    score: { canDo: 58, wantIt: 49, worthApplying: 52 },
  },
];

const UNSCORED: readonly ReadPostingSpec[] = [
  {
    company: "Bellweather Apps",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 2,
  },
  {
    company: "Crestline Media",
    title: "Product Engineer",
    location: REMOTE,
    hoursOld: 5,
  },
];

const FILTERED_OUT: readonly ReadPostingSpec[] = [
  {
    company: "Pellucid Software",
    title: "Senior Frontend Engineer",
    location: REMOTE,
    hoursOld: 10,
    filteredRule: {
      rule: "closed",
      reason: "The page says the job is no longer open.",
    },
  },
  {
    company: "Rushlight Labs",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 14,
    salaryMinimumDollars: 95_000,
    salaryMaximumDollars: 115_000,
    filteredRule: {
      rule: "salary",
      reason:
        "The top of the range, $115,000 a year, is below the minimum of $150,000.",
    },
  },
  {
    company: "Edelweiss Systems",
    title: "Product Engineer",
    location: "Berlin, Germany only",
    hoursOld: 18,
    filteredRule: {
      rule: "location",
      reason: "The job is open to applicants in Germany only.",
    },
  },
];

// Two jobs that fit, and the most that are kept, among them one with no place
// and one with no time.
const TWO_FITS: readonly SeedBoardFit[] = [
  { title: "Web Engineer", location: REMOTE, daysOld: 2 },
  { title: "Web Engineer", location: REMOTE, daysOld: 9 },
];
const FIVE_FITS: readonly SeedBoardFit[] = [
  { title: "Design Engineer", location: REMOTE, daysOld: 1 },
  { title: "Design Engineer", location: "New York, NY", daysOld: 4 },
  { title: "Design Engineer (Remote)", location: undefined, daysOld: 8 },
  { title: "Design Engineer", location: "Austin, TX", daysOld: 20 },
  { title: "Design Engineer", location: REMOTE },
];

const UNVERIFIED: readonly ReadPostingSpec[] = [
  {
    company: "Thistledown Apps",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 6,
    isListingMissing: true,
    address: `${LINKEDIN_JOBS}/9000000201/`,
    listingError: siteAnsweredMessage(HTTP_TOO_MANY),
  },
  {
    company: "Cascadia Works",
    title: "Design Engineer",
    location: REMOTE,
    hoursOld: 22,
    isListingMissing: true,
    listingError: OVER_BUDGET_SKIP_MESSAGE,
    boardFits: FIVE_FITS,
  },
  {
    company: "Otterburn Labs",
    title: "Web Engineer",
    location: REMOTE,
    hoursOld: 4,
    nextTryInHours: 1,
    address: `${LINKEDIN_JOBS}/9000000202/`,
    boardFits: TWO_FITS,
  },
  {
    company: "Quarrystone Apps",
    title: "Product Engineer",
    location: REMOTE,
    hoursOld: 13,
    isListingMissing: true,
    hasNoLink: true,
  },
];

function seedAll(
  database: Database,
  profileVersionId: number,
  specs: readonly ReadPostingSpec[],
): PostingRow[] {
  return specs.map((spec) => seedReadPosting(database, profileVersionId, spec));
}

// The first is a company the owner marked as an agency, the second one marked
// as not, and the last two are marked by the app.
const AGENCY_POSTINGS: readonly ReadPostingSpec[] = [
  {
    company: "Brightpath Staffing",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 4,
    score: {
      canDo: 82,
      wantIt: 70,
      worthApplying: 76,
      companyLabel: "Telehealth platform",
    },
  },
  {
    company: "Cedar Works",
    title: "Product Engineer",
    location: REMOTE,
    hoursOld: 8,
    score: { canDo: 86, wantIt: 80, worthApplying: 83 },
  },
  {
    company: "Lattice Talent Partners",
    title: "Senior Software Engineer",
    location: REMOTE,
    hoursOld: 11,
    score: { canDo: 77, wantIt: 68, worthApplying: 72 },
  },
  {
    company: "Ashgrove Studio",
    title: "UI Engineer",
    location: REMOTE,
    hoursOld: 16,
    score: { canDo: 75, wantIt: 71, worthApplying: 73 },
  },
];

function seedAgencies(
  database: Database,
  profileVersionId: number,
): PostingRow[] {
  const now = new Date().toISOString();
  const postings = seedAll(database, profileVersionId, AGENCY_POSTINGS);
  const [ownerAgency, ownerNotAgency, markedAgency, markedNotAgency] =
    postings.map((posting) => posting.id);
  setCompanyAgency(database, { postingId: ownerAgency, isAgency: true, now });
  setCompanyAgency(database, {
    postingId: ownerNotAgency,
    isAgency: false,
    now,
  });
  insertAgencyMark(database, { postingId: markedAgency, isAgency: true, now });
  insertAgencyMark(database, {
    postingId: markedNotAgency,
    isAgency: false,
    now,
  });
  return postings;
}

// Other jobs at the company of an unread job, each by how many days ago it was
// first seen. Cascadia Works has more than a card or a page shows.
type CompanyMate = {
  readonly company: string;
  readonly title: string;
  readonly daysOld: number;
  readonly worthApplying: number;
  readonly savedDaysAgo?: number;
  readonly dismissedDaysAgo?: number;
  readonly hasNoLocation?: boolean;
};

const COMPANY_MATES: readonly CompanyMate[] = [
  {
    company: "Otterburn Labs",
    title: "Senior Frontend Engineer",
    daysOld: 22,
    worthApplying: 88,
    savedDaysAgo: 21,
  },
  {
    company: "Otterburn Labs",
    title: "Product Engineer",
    daysOld: 61,
    worthApplying: 64,
    dismissedDaysAgo: 60,
  },
  {
    company: "Thistledown Apps",
    title: "Product Engineer",
    daysOld: 5,
    worthApplying: 72,
  },
  {
    company: "Cascadia Works",
    title: "Senior Frontend Engineer",
    daysOld: 1,
    worthApplying: 91,
    hasNoLocation: true,
  },
  {
    company: "Cascadia Works",
    title: "Frontend Engineer",
    daysOld: 2,
    worthApplying: 84,
  },
  {
    company: "Cascadia Works",
    title: "Product Engineer",
    daysOld: 3,
    worthApplying: 77,
  },
  {
    company: "Cascadia Works",
    title: "UI Engineer",
    daysOld: 4,
    worthApplying: 70,
  },
  {
    company: "Cascadia Works",
    title: "Web Engineer",
    daysOld: 5,
    worthApplying: 63,
  },
  {
    company: "Cascadia Works",
    title: "Full Stack Engineer",
    daysOld: 6,
    worthApplying: 56,
  },
];

function seedCompanyMate(
  database: Database,
  profileVersionId: number,
  mate: CompanyMate,
): PostingRow {
  const posting = seedReadPosting(database, profileVersionId, {
    company: mate.company,
    title: mate.title,
    location: mate.hasNoLocation === true ? undefined : REMOTE,
    hoursOld: mate.daysOld * HOURS_PER_DAY - 1,
    score: { canDo: 80, wantIt: 70, worthApplying: mate.worthApplying },
  });
  if (mate.savedDaysAgo !== undefined) {
    insertSavedJob(database, posting.id, daysAgo(mate.savedDaysAgo));
  }
  if (mate.dismissedDaysAgo !== undefined) {
    insertDismissedJob(database, posting.id, daysAgo(mate.dismissedDaysAgo));
  }
  return posting;
}

function seedCompanyMates(
  database: Database,
  profileVersionId: number,
): PostingRow[] {
  return COMPANY_MATES.map((mate) =>
    seedCompanyMate(database, profileVersionId, mate),
  );
}

// The seed writes the verdicts and the scores itself, so the filter tasks that
// saving a read listing queued, and the score tasks its reads queued, have
// nothing left to do.
export function finishWrittenTasks(database: Database): void {
  const now = new Date();
  const kinds = [FILTER_POSTING_TASK_KIND, SCORE_POSTING_TASK_KIND];
  for (;;) {
    const task = claimDueTask(database, now, kinds);
    if (task === undefined) {
      return;
    }
    completeTask(database, task, now);
  }
}

export function seedPostings(
  database: Database,
  profileVersionId: number,
): PostingRow[] {
  const postings = [
    MATCHES,
    LOW_SCORES,
    UNSCORED,
    FILTERED_OUT,
    UNVERIFIED,
  ].flatMap((specs) => seedAll(database, profileVersionId, specs));
  return [
    ...postings,
    ...seedAgencies(database, profileVersionId),
    ...seedCompanyMates(database, profileVersionId),
  ];
}
