import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  type FilterRule,
  hasFilteredVerdict,
  hasRuleVerdict,
  insertFilterVerdict,
} from "@job-finder/database/filter-verdict-queries";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import {
  hasAgencyMark,
  insertAgencyMark,
} from "@job-finder/database/agency-queries";
import {
  hasContractMark,
  insertContractMark,
} from "@job-finder/database/contract-queries";
import { findPostingById } from "@job-finder/database/posting-queries";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import {
  queueDeepReadForPassedPosting,
  queueDeepReadForReplacement,
} from "@job-finder/database/deep-read-queries";
import { postingTextOf } from "@job-finder/database/posting-text";
import { isPostingDismissed } from "@job-finder/database/saved-job-queries";
import { hasOpenPostingTask } from "@job-finder/database/task-queries";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import {
  type OwnerHome,
  ownerHomeOf,
} from "@job-finder/portfolio-client/owner-home";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { checkClosed } from "@job-finder/posting-filter/closed-rule";
import { askLocationQuestions } from "@job-finder/posting-filter/location-questions";
import { checkLocation } from "@job-finder/posting-filter/location-rule";
import type { RuleResult } from "@job-finder/posting-filter/rule-result";
import { checkSalary } from "@job-finder/posting-filter/salary-rule";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { errorMessage } from "@job-finder/utilities/error-message";
import { isFilled } from "@job-finder/utilities/text-checks";
import { decideAgencyMark } from "./agency-mark.ts";
import { decideContractMark } from "./contract-mark.ts";
import { postingDetailsOf } from "./posting-text.ts";
import { type PostingTask, readPostingTask } from "./posting-task.ts";

type FilterPostingDependencies = {
  readonly createTypeSafeClient: TypeSafeClientFactory;
  readonly dailyCapDollars: number;
};

type RuleVerdict = RuleResult & { readonly rule: FilterRule };

// home is set when Jev is to be asked about the location, and the verdicts then
// lack the location one.
type PendingCheck = {
  readonly details: ListingDetails;
  readonly profile: ProfileVersionRow | undefined;
  readonly home: OwnerHome | undefined;
  readonly verdicts: readonly RuleVerdict[];
};

const LONGEST_REASON = 500;
const NO_HOME_REASON = "No home in the resume bank.";
const NO_PLACE_REASON = "The listing gives no place.";
const OVER_BUDGET_REASON = "Skipped: over the model budget.";
const FAILED_REASON = "The location check failed: ";
const FAILED_FILTER_REASON = "The check failed: ";
const FILTER_RULES: readonly FilterRule[] = ["closed", "salary", "location"];

// Call it inside a transaction, with all the run's verdicts. A verdict that is
// already stored is kept.
function storeVerdicts(
  database: Database,
  stored: {
    readonly postingId: number;
    readonly profileVersionId: number | undefined;
    readonly now: Date;
    readonly isBudgetIgnored: boolean;
  },
  verdicts: readonly RuleVerdict[],
): void {
  for (const verdict of verdicts) {
    insertFilterVerdict(database, {
      postingId: stored.postingId,
      profileVersionId: stored.profileVersionId,
      createdAt: stored.now.toISOString(),
      ...verdict,
    });
  }
  queueReadOfPassedPosting(database, stored);
}

// Only the owner's replacement puts ignoreBudget on a filter, and its read then
// runs past the budget too, whatever the job's age.
function queueReadOfPassedPosting(
  database: Database,
  { postingId, now, isBudgetIgnored }: Parameters<typeof storeVerdicts>[1],
): void {
  if (isBudgetIgnored && !hasFilteredVerdict(database, postingId)) {
    queueDeepReadForReplacement(database, postingId, now);
    return;
  }
  queueDeepReadForPassedPosting(database, postingId, now);
}

type LocationPlan =
  | { readonly kind: "none" }
  | { readonly kind: "settled"; readonly result: RuleResult }
  | { readonly kind: "ask"; readonly home: OwnerHome };

const NO_LOCATION: LocationPlan = { kind: "none" };

function passWith(reason: string): LocationPlan {
  return { kind: "settled", result: { outcome: "pass", reason } };
}

// A second run finds the stored verdict and makes no call.
function isLocationUnneeded(
  database: Database,
  postingId: number,
  profileVersionId: number | undefined,
  verdicts: readonly RuleVerdict[],
): boolean {
  return (
    verdicts.some((verdict) => verdict.outcome === "filtered") ||
    hasRuleVerdict(database, postingId, "location", profileVersionId)
  );
}

function planLocation(
  database: Database,
  now: Date,
  context: {
    readonly task: PostingTask;
    readonly profile: ProfileVersionRow | undefined;
    readonly home: OwnerHome;
    readonly details: ListingDetails;
    readonly verdicts: readonly RuleVerdict[];
    readonly dailyCapDollars: number;
  },
): LocationPlan {
  const { task, profile, home, details, verdicts, dailyCapDollars } = context;
  if (isLocationUnneeded(database, task.postingId, profile?.id, verdicts)) {
    return NO_LOCATION;
  }
  if (home.country === undefined) {
    return passWith(NO_HOME_REASON);
  }
  if (!isFilled(details.locationText) && !isFilled(details.description)) {
    return passWith(NO_PLACE_REASON);
  }
  if (
    isCallOverBudget(database, now, {
      isBudgetIgnored: task.isBudgetIgnored,
      dailyCapDollars,
    })
  ) {
    return passWith(OVER_BUDGET_REASON);
  }
  return { kind: "ask", home };
}

// Undefined means the run is done: the posting is dismissed or has no text.
function settleBeforeCall(
  database: Database,
  now: Date,
  task: PostingTask,
  dailyCapDollars: number,
): PendingCheck | undefined {
  const found = postingDetailsOf(database, task.postingId);
  if (isPostingDismissed(database, task.postingId) || found === undefined) {
    return undefined;
  }
  const { details } = found;
  const profile = findLatestProfileVersion(database);
  const verdicts: RuleVerdict[] = [
    { rule: "closed", ...checkClosed(details) },
    { rule: "salary", ...checkSalary(details, profile) },
  ];
  const plan = planLocation(database, now, {
    task,
    profile,
    home: ownerHomeOf(readNewestBank(database)),
    details,
    verdicts,
    dailyCapDollars,
  });
  if (plan.kind === "ask") {
    return { details, profile, home: plan.home, verdicts };
  }
  return {
    details,
    profile,
    home: undefined,
    verdicts:
      plan.kind === "settled"
        ? [...verdicts, { rule: "location", ...plan.result }]
        : verdicts,
  };
}

// A call that throws is a pass that says so: a failed check counts as unknown,
// and unknown passes. Never call it inside a transaction: it waits on the
// network.
async function askLocation(
  database: Database,
  now: Date,
  task: PostingTask,
  context: {
    readonly home: OwnerHome;
    readonly details: ListingDetails;
    readonly createTypeSafeClient: TypeSafeClientFactory;
  },
): Promise<RuleResult> {
  try {
    const client = context.createTypeSafeClient({
      database,
      now,
      postingId: task.postingId,
    });
    return checkLocation(
      await askLocationQuestions(client, context.home, context.details),
    );
  } catch (error) {
    return {
      outcome: "pass",
      reason: `${FAILED_REASON}${errorMessage(error)}`.slice(0, LONGEST_REASON),
    };
  }
}

// Undefined is a mark that is not stored by this run.
type Marks = {
  readonly isAgency: boolean | undefined;
  readonly isContract: boolean | undefined;
};

const NO_MARKS: Marks = { isAgency: undefined, isContract: undefined };

// The last step: a posting that no rule has filtered out is asked about each
// mark it does not have yet, one call after the other.
async function checkMarks(
  database: Database,
  now: Date,
  context: FilterPostingDependencies & {
    readonly task: PostingTask;
    readonly pending: PendingCheck;
    readonly verdicts: readonly RuleVerdict[];
  },
): Promise<Marks> {
  const { task, pending, verdicts } = context;
  const posting = findPostingById(database, task.postingId);
  if (
    posting === undefined ||
    verdicts.some((verdict) => verdict.outcome === "filtered") ||
    hasFilteredVerdict(database, task.postingId)
  ) {
    return NO_MARKS;
  }
  const markContext = {
    posting,
    details: pending.details,
    isBudgetIgnored: task.isBudgetIgnored,
    dailyCapDollars: context.dailyCapDollars,
    createTypeSafeClient: context.createTypeSafeClient,
  };
  const isAgency = hasAgencyMark(database, task.postingId)
    ? undefined
    : await decideAgencyMark(database, now, markContext);
  const isContract = hasContractMark(database, task.postingId)
    ? undefined
    : await decideContractMark(database, now, markContext);
  return { isAgency, isContract };
}

// Call it inside the transaction of the verdicts.
function storeMarks(
  database: Database,
  now: Date,
  postingId: number,
  { isAgency, isContract }: Marks,
): void {
  const stored = { postingId, now: now.toISOString() };
  if (isAgency !== undefined) {
    insertAgencyMark(database, { ...stored, isAgency });
  }
  if (isContract !== undefined) {
    insertContractMark(database, { ...stored, isContract });
  }
}

async function verdictsWithLocation(
  database: Database,
  now: Date,
  task: PostingTask,
  context: {
    readonly pending: PendingCheck;
    readonly createTypeSafeClient: TypeSafeClientFactory;
  },
): Promise<readonly RuleVerdict[]> {
  const { pending, createTypeSafeClient } = context;
  const { home, details } = pending;
  if (home === undefined) {
    return pending.verdicts;
  }
  const result = await askLocation(database, now, task, {
    home,
    details,
    createTypeSafeClient,
  });
  return [...pending.verdicts, { rule: "location", ...result }];
}

// False once the owner saved another text during the calls, which queued what
// comes next: nothing found in the old text is stored.
function isTextUnchanged(
  database: Database,
  postingId: number,
  details: ListingDetails,
): boolean {
  return (
    postingTextOf(database, postingId)?.description === details.description
  );
}

// The marks are stored with the verdicts, so a job is never on Search before
// them.
async function finishFilter(
  database: Database,
  now: Date,
  task: PostingTask,
  pending: PendingCheck,
  dependencies: FilterPostingDependencies,
): Promise<void> {
  const verdicts = await verdictsWithLocation(database, now, task, {
    pending,
    createTypeSafeClient: dependencies.createTypeSafeClient,
  });
  const marks = await checkMarks(database, now, {
    task,
    pending,
    verdicts,
    ...dependencies,
  });
  runInTransaction(database, () => {
    if (!isTextUnchanged(database, task.postingId, pending.details)) {
      return;
    }
    storeVerdicts(
      database,
      {
        postingId: task.postingId,
        profileVersionId: pending.profile?.id,
        now,
        isBudgetIgnored: task.isBudgetIgnored,
      },
      verdicts,
    );
    storeMarks(database, now, task.postingId, marks);
  });
}

// The listing's text is untrusted: Jev reads it as state, and
// code acts only on two probabilities. A second run for the same profile
// version calls nothing and queues no second read.
export function createFilterPosting({
  createTypeSafeClient,
  dailyCapDollars,
}: FilterPostingDependencies) {
  return async function filterPostingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, FILTER_POSTING_TASK_KIND);
    const pending = runInTransaction(database, () =>
      settleBeforeCall(database, now, task, dailyCapDollars),
    );
    if (pending !== undefined) {
      await finishFilter(database, now, task, pending, {
        createTypeSafeClient,
        dailyCapDollars,
      });
    }
  };
}

// Unknown passes: each rule with no verdict gets a pass with the
// error as its reason. A stored verdict is kept, so a filtered posting stays
// out of New, and a second run changes nothing.
export function failFilterPosting(
  database: Database,
  now: Date,
  payload: unknown,
  errorMessage: string,
): void {
  const task = readPostingTask(payload, FILTER_POSTING_TASK_KIND);
  // A save during this run queued a filter for its text, which then decides.
  const text = postingTextOf(database, task.postingId);
  if (
    text === undefined ||
    (text.isOwners &&
      hasOpenPostingTask(database, FILTER_POSTING_TASK_KIND, task.postingId))
  ) {
    return;
  }
  const reason = `${FAILED_FILTER_REASON}${errorMessage}`.slice(
    0,
    LONGEST_REASON,
  );
  storeVerdicts(
    database,
    {
      postingId: task.postingId,
      profileVersionId: findLatestProfileVersion(database)?.id,
      now,
      isBudgetIgnored: task.isBudgetIgnored,
    },
    FILTER_RULES.map((rule) => ({ rule, outcome: "pass", reason })),
  );
}
