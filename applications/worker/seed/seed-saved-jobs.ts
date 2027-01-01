import type { Database } from "@job-finder/database/database-connection";
import { dismissForGood } from "@job-finder/database/dismissal-queries";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import type { PostingRow } from "@job-finder/database/posting-queries";
import { readSavedJobStatus } from "@job-finder/database/saved-job-statuses";
import { JUDGED_JOB_COUNT } from "@job-finder/database/reading-quality-queries";
import { seedReadPosting } from "./seed-read-posting.ts";
import { daysAgo, HOURS_PER_DAY } from "./seed-time.ts";

const REMOTE = "Remote, United States";
const RETURNED_JOB_DISMISSED_DAYS_AGO = 40;
const NEVER_SHOWN_DISMISSED_DAYS_AGO = 19;
const GOOD_SCORE = { canDo: 86, wantIt: 80, worthApplying: 84 };

// moves reads "status:days", each the days after the job was saved.
type SavedJobPlan = {
  readonly company: string;
  readonly title: string;
  readonly savedDaysAgo: number;
  readonly moves: string;
  // Its page was read before it was saved, and nothing since.
  readonly isSavedBeforeResumes?: boolean;
};

const PLANS: readonly SavedJobPlan[] = [
  {
    company: "Aldergate Systems",
    title: "Frontend Engineer",
    savedDaysAgo: 55,
    moves: "reviewing:1 applied:2 rejected:12",
  },
  {
    company: "Birchfield Software",
    title: "Product Engineer",
    savedDaysAgo: 54,
    moves: "applied:1 no_response:26",
  },
  {
    company: "Cobalt Harbor",
    title: "Senior Software Engineer",
    savedDaysAgo: 52,
    moves: "reviewing:1 applied:3 interviewing:9 rejected:21",
  },
  {
    company: "Driftwood Labs",
    title: "Design Engineer",
    savedDaysAgo: 49,
    moves: "applied:1 interviewing:8 withdrawn:14",
  },
  {
    company: "Elmstead Health",
    title: "Senior Frontend Engineer",
    savedDaysAgo: 47,
    moves: "reviewing:2 applied:3 rejected:10",
  },
  {
    company: "Fernhill Analytics",
    title: "Full Stack Engineer",
    savedDaysAgo: 45,
    moves: "applied:1 no_response:23",
  },
  {
    company: "Granite Peak Software",
    title: "UI Engineer",
    savedDaysAgo: 43,
    moves: "reviewing:1 applied:2 interviewing:12 rejected:26",
  },
  {
    company: "Hollowbrook Games",
    title: "Web Engineer",
    savedDaysAgo: 41,
    moves: "applied:2 no_response:24",
  },
  {
    company: "Ironwood Robotics",
    title: "Platform Engineer",
    savedDaysAgo: 40,
    moves: "reviewing:1 applied:1 interviewing:7 offer:20 accepted:24",
  },
  {
    company: "Juniper Ledger",
    title: "Frontend Engineer",
    savedDaysAgo: 38,
    moves: "reviewing:2 applied:3 rejected:9",
  },
  {
    company: "Kestrel Works",
    title: "Product Engineer",
    savedDaysAgo: 36,
    moves: "applied:1 interviewing:6 rejected:15",
  },
  {
    company: "Lanternfish Media",
    title: "Senior Frontend Engineer",
    savedDaysAgo: 34,
    moves: "reviewing:1 applied:2 no_response:21",
  },
  {
    company: "Marrow and Finch",
    title: "Design Engineer",
    savedDaysAgo: 33,
    moves: "applied:1 interviewing:10 offer:22 withdrawn:25",
  },
  {
    company: "Nightingale Cloud",
    title: "Staff Frontend Engineer",
    savedDaysAgo: 31,
    moves: "reviewing:1 applied:2 rejected:7",
  },
  {
    company: "Oakline Logistics",
    title: "Full Stack Engineer",
    savedDaysAgo: 30,
    moves: "applied:1 interviewing:9 rejected:14",
  },
  {
    company: "Pinecrest Finance",
    title: "Senior Software Engineer",
    savedDaysAgo: 28,
    moves: "reviewing:2 applied:3 no_response:20",
  },
  {
    company: "Quillon Tools",
    title: "UI Engineer",
    savedDaysAgo: 27,
    moves: "applied:1 interviewing:6",
  },
  {
    company: "Redwater Studio",
    title: "Product Engineer",
    savedDaysAgo: 26,
    moves: "reviewing:1 applied:2 rejected:6",
  },
  {
    company: "Stonebridge Data",
    title: "Platform Engineer",
    savedDaysAgo: 24,
    moves: "applied:1 interviewing:7 offer:15",
  },
  {
    company: "Tidewell Energy",
    title: "Frontend Engineer",
    savedDaysAgo: 23,
    moves: "reviewing:1 applied:2 interviewing:9",
  },
  {
    company: "Umber Labs",
    title: "Senior Frontend Engineer",
    savedDaysAgo: 21,
    moves: "applied:1 rejected:5",
  },
  {
    company: "Vesper Education",
    title: "Web Engineer",
    savedDaysAgo: 20,
    moves: "reviewing:1 applied:2",
  },
  {
    company: "Willowmere Travel",
    title: "Design Engineer",
    savedDaysAgo: 19,
    moves: "applied:1 interviewing:5 withdrawn:10",
  },
  {
    company: "Yarrow Software",
    title: "Full Stack Engineer",
    savedDaysAgo: 17,
    moves: "reviewing:1 applied:2 interviewing:8",
  },
  {
    company: "Zephyr Maps",
    title: "Product Engineer",
    savedDaysAgo: 16,
    moves: "applied:1",
  },
  {
    company: "Alpenglow Security",
    title: "Senior Software Engineer",
    savedDaysAgo: 14,
    moves: "reviewing:1 applied:2",
  },
  {
    company: "Brindle Commerce",
    title: "Frontend Engineer",
    savedDaysAgo: 12,
    moves: "applied:1 rejected:6",
  },
  {
    company: "Copperleaf Pay",
    title: "Senior Frontend Engineer",
    savedDaysAgo: 11,
    moves: "reviewing:1 applied:2",
  },
  {
    company: "Dunmore Learning",
    title: "UI Engineer",
    savedDaysAgo: 9,
    moves: "applied:1",
  },
  {
    company: "Evenfall Health",
    title: "Product Engineer",
    savedDaysAgo: 8,
    moves: "reviewing:1 applied:2",
  },
  {
    company: "Fairhaven Games",
    title: "Web Engineer",
    savedDaysAgo: 6,
    // Marked Applied by seedResumes, once it has a resume to keep.
    moves: "",
  },
  {
    company: "Gladewater Systems",
    title: "Platform Engineer",
    savedDaysAgo: 5,
    moves: "reviewing:1",
  },
  {
    company: "Havenridge Software",
    title: "Frontend Engineer",
    savedDaysAgo: 4,
    moves: "reviewing:2",
    isSavedBeforeResumes: true,
  },
  {
    company: "Ivywood Labs",
    title: "Design Engineer",
    savedDaysAgo: 3,
    moves: "",
  },
  {
    company: "Jasper Quay",
    title: "Full Stack Engineer",
    savedDaysAgo: 2,
    moves: "",
  },
  {
    company: "Orchard Labs",
    title: "Frontend Engineer",
    savedDaysAgo: 4,
    moves: "reviewing:1",
  },
  {
    company: "Pennyroyal Software",
    title: "UI Engineer",
    savedDaysAgo: 3,
    moves: "reviewing:1",
  },
  {
    company: "Kingfisher Technology",
    title: "Product Engineer",
    savedDaysAgo: 3,
    moves: "reviewing:1 dismissed:2",
  },
];

// The jobs saved longest ago, as many as App quality judges by.
export const OLDEST_SAVED_COMPANIES: readonly string[] = PLANS.toSorted(
  (first, second) => second.savedDaysAgo - first.savedDaysAgo,
)
  .slice(0, JUDGED_JOB_COUNT)
  .map(({ company }) => company);

function atDaysAfter(savedDaysAgo: number, days: number): string {
  return daysAgo(savedDaysAgo - days);
}

function parseMoves(moves: string): { status: string; days: number }[] {
  return moves
    .split(" ")
    .filter((move) => move !== "")
    .map((move) => {
      const [status = "", days = ""] = move.split(":");
      if (
        readSavedJobStatus(status) === undefined ||
        Number.isNaN(Number(days))
      ) {
        throw new Error(`The seed has a move that cannot be read: ${move}`);
      }
      return { status, days: Number(days) };
    });
}

function seedPlan(
  database: Database,
  profileVersionId: number,
  plan: SavedJobPlan,
): PostingRow {
  const posting = seedReadPosting(database, profileVersionId, {
    company: plan.company,
    title: plan.title,
    location: REMOTE,
    hoursOld: (plan.savedDaysAgo + 1) * HOURS_PER_DAY,
    score: GOOD_SCORE,
    readAt:
      plan.isSavedBeforeResumes === true
        ? daysAgo(plan.savedDaysAgo + 1)
        : undefined,
  });
  const savedJob = insertSavedJob(
    database,
    posting.id,
    daysAgo(plan.savedDaysAgo),
  );
  if (savedJob === undefined) {
    throw new Error(`The seed could not save ${plan.company}.`);
  }
  for (const move of parseMoves(plan.moves)) {
    const at = atDaysAfter(plan.savedDaysAgo, move.days);
    changeSavedJobStatus(database, {
      savedJobId: savedJob.id,
      postingId: posting.id,
      status: readSavedJobStatus(move.status) ?? "saved",
      at,
      recordedAt: at,
    });
  }
  return posting;
}

function seedDismissedPosting(
  database: Database,
  profileVersionId: number,
): PostingRow {
  const posting = seedReadPosting(database, profileVersionId, {
    company: "Larkspur Interactive",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 30,
    score: { canDo: 72, wantIt: 55, worthApplying: 61 },
  });
  insertDismissedJob(database, posting.id, daysAgo(1));
  return posting;
}

// Dismissed over a month ago and back on Matches, posted again.
function seedReturnedPosting(
  database: Database,
  profileVersionId: number,
): PostingRow[] {
  const job = {
    company: "Foxglove Interactive",
    title: "Design Engineer",
    location: REMOTE,
    score: { canDo: 79, wantIt: 74, worthApplying: 77 },
  };
  const earlier = seedReadPosting(database, profileVersionId, {
    ...job,
    hoursOld: (RETURNED_JOB_DISMISSED_DAYS_AGO + 1) * HOURS_PER_DAY,
  });
  insertDismissedJob(
    database,
    earlier.id,
    daysAgo(RETURNED_JOB_DISMISSED_DAYS_AGO),
  );
  const returned = seedReadPosting(database, profileVersionId, {
    ...job,
    hoursOld: 6,
    isPostedAgain: true,
  });
  return [earlier, returned];
}

// A job the owner asked never to see again.
function seedNeverShown(
  database: Database,
  profileVersionId: number,
): PostingRow {
  const posting = seedReadPosting(database, profileVersionId, {
    company: "Nettlebed Systems",
    title: "Web Engineer",
    location: REMOTE,
    hoursOld: (NEVER_SHOWN_DISMISSED_DAYS_AGO + 1) * HOURS_PER_DAY,
    score: { canDo: 64, wantIt: 48, worthApplying: 60 },
  });
  dismissForGood(database, posting.id, daysAgo(NEVER_SHOWN_DISMISSED_DAYS_AGO));
  return posting;
}

// Saved though no try could read its page.
function seedSavedUnread(
  database: Database,
  profileVersionId: number,
): PostingRow {
  const posting = seedReadPosting(database, profileVersionId, {
    company: "Sorrelfield Software",
    title: "Frontend Engineer",
    location: REMOTE,
    hoursOld: 50,
    isListingMissing: true,
  });
  insertSavedJob(database, posting.id, daysAgo(2));
  return posting;
}

export function seedSavedJobs(
  database: Database,
  profileVersionId: number,
): PostingRow[] {
  const saved = PLANS.map((plan) => seedPlan(database, profileVersionId, plan));
  return [
    ...saved,
    seedSavedUnread(database, profileVersionId),
    seedDismissedPosting(database, profileVersionId),
    ...seedReturnedPosting(database, profileVersionId),
    seedNeverShown(database, profileVersionId),
  ];
}
