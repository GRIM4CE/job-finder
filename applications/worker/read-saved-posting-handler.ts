import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  findDoneDeepRead,
  hasDoneDeepRead,
  insertDeepRead,
  knockoutsOf,
  type NewDeepRead,
  postingTextHash,
  quotesOf,
} from "@job-finder/database/deep-read-queries";
import { checkOf } from "@job-finder/database/knockout-check-queries";
import { READ_SAVED_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { insertReadComparison } from "@job-finder/database/read-comparison-queries";
import {
  findBuildingResume,
  finishResume,
  queueResumeBuild,
  RESUME_FAILURE_REASONS,
  type ResumeEnd,
} from "@job-finder/database/resume-queries";
import { isPostingSaved } from "@job-finder/database/saved-job-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import { compareReads } from "@job-finder/posting-reading/read-comparison";
import {
  readSavedPosting,
  SAVED_POSTING_READ_MODEL,
} from "@job-finder/posting-reading/read-saved-posting";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { isFilled } from "@job-finder/utilities/text-checks";
import { checkPostingKnockouts } from "./knockout-check-step.ts";
import {
  lastReadOf,
  newReadOf,
  type PostingReader,
  textToRead,
} from "./posting-read-step.ts";
import { type PostingTask, readPostingTask } from "./posting-task.ts";

type ReadSavedPostingDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly createTypeSafeClient: TypeSafeClientFactory;
  readonly dailyCapDollars: number;
};

type DoneRead = Extract<NewDeepRead, { state: "done" }>;

const SAVE_READER: PostingReader = {
  kind: "save",
  model: SAVED_POSTING_READ_MODEL,
  read: readSavedPosting,
};

// Undefined also for a posting that is not saved, or is dismissed by now.
function textOfSavedJob(database: Database, postingId: number) {
  return isPostingSaved(database, postingId)
    ? textToRead(database, postingId)
    : undefined;
}

// The build that waits for this read ends as the read did.
function endWaitingBuild(
  database: Database,
  now: Date,
  postingId: number,
  end: ResumeEnd,
): void {
  const resume = findBuildingResume(database, postingId);
  if (resume !== undefined) {
    finishResume(database, resume.id, end, now);
  }
}

// How a build ends when the read it waits for is not done. A read that failed
// says so in the words given.
function buildEndOf(read: NewDeepRead, failedReason: string): ResumeEnd {
  if (read.state === "over_budget") {
    return { state: "over_budget" };
  }
  const lastError =
    read.state === "too_short" ? RESUME_FAILURE_REASONS.tooShort : failedReason;
  return { state: "failed", lastError };
}

function saveUndoneRead(
  database: Database,
  now: Date,
  read: NewDeepRead,
  failedReason: string,
): void {
  runInTransaction(database, () => {
    insertDeepRead(database, read);
    endWaitingBuild(
      database,
      now,
      read.postingId,
      buildEndOf(read, failedReason),
    );
  });
}

// The build that waits for this read is given it and queued.
function goOnWithBuild(
  database: Database,
  now: Date,
  { postingId, isBudgetIgnored }: PostingTask,
  textHash: string,
): void {
  const resume = findBuildingResume(database, postingId);
  const read = findDoneDeepRead(database, postingId, textHash, "save");
  if (resume !== undefined && read !== undefined) {
    const deepReadId = read.latest.id;
    queueResumeBuild(database, resume.id, {
      deepReadId,
      now,
      isBudgetIgnored,
    });
  }
}

// As textOfSavedJob, ending the waiting build when the job is gone or its
// posting has no text.
function textForRead(database: Database, now: Date, postingId: number) {
  const pending = textOfSavedJob(database, postingId);
  if (!isFilled(pending?.description)) {
    endWaitingBuild(database, now, postingId, {
      state: "failed",
      lastError: RESUME_FAILURE_REASONS.nothingToBuildFrom,
    });
  }
  return pending;
}

// The save read and how it differs from the first read of the same text are
// saved together or not at all. With no first read there is nothing to compare.
function saveComparedRead(
  database: Database,
  description: string,
  read: DoneRead,
): void {
  runInTransaction(database, () => {
    const deepReadId = insertDeepRead(database, read);
    const earlier = findDoneDeepRead(
      database,
      read.postingId,
      read.textHash,
      "arrival",
    );
    if (deepReadId === undefined || earlier === undefined) {
      return;
    }
    const earlierRead = {
      asks: earlier.asks.map((ask) => ({
        label: ask.label,
        quotes: quotesOf(ask),
      })),
      knockouts: knockoutsOf(earlier.latest),
    };
    insertReadComparison(database, {
      deepReadId,
      earlierReadId: earlier.latest.id,
      createdAt: read.createdAt,
      ...compareReads({
        description,
        saveRead: read,
        earlierRead,
        earlierCheck: checkOf(database, earlier.latest),
      }),
    });
  });
}

// Opus's read of a saved job's posting, then the second model's check of it,
// then the build that waits for them. A run that finds the read goes on with
// what is missing. No score is queued: the posting is not scored again (0136).
export function createReadSavedPosting(
  dependencies: ReadSavedPostingDependencies,
) {
  return async function readSavedPostingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, READ_SAVED_POSTING_TASK_KIND);
    const { postingId } = task;
    const pending = textForRead(database, now, postingId);
    if (pending === undefined) {
      return;
    }
    const textHash = postingTextHash(pending.description);
    if (!hasDoneDeepRead(database, postingId, textHash, "save")) {
      const read = await newReadOf(database, now, {
        ...dependencies,
        reader: SAVE_READER,
        task,
        pending,
      });
      if (read.state !== "done") {
        const reason = RESUME_FAILURE_REASONS.unusableAnswer;
        saveUndoneRead(database, now, read, reason);
        return;
      }
      saveComparedRead(database, pending.description, read);
    }
    await checkPostingKnockouts(database, now, {
      ...dependencies,
      ...task,
      textHash,
      kind: "save",
      description: pending.description,
    });
    goOnWithBuild(database, now, task, textHash);
  };
}

// After the last try the failed read is kept, and the waiting build ends with
// it. With a done one there, only its check was lost: the build goes on.
export function failReadSavedPosting(
  database: Database,
  now: Date,
  payload: unknown,
  errorMessage: string,
): void {
  const task = readPostingTask(payload, READ_SAVED_POSTING_TASK_KIND);
  const { postingId } = task;
  const pending = textForRead(database, now, postingId);
  if (pending === undefined) {
    return;
  }
  const textHash = postingTextHash(pending.description);
  if (hasDoneDeepRead(database, postingId, textHash, "save")) {
    goOnWithBuild(database, now, task, textHash);
    return;
  }
  const read = lastReadOf(SAVE_READER, now, pending, errorMessage);
  saveUndoneRead(database, now, read, RESUME_FAILURE_REASONS.noAnswer);
}
