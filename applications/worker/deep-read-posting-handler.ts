import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  findArrivalRead,
  hasDoneDeepRead,
  insertDeepRead,
  type NewDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { findPostingReader } from "@job-finder/database/posting-reader-queries";
import { queueScoreAfterRead } from "@job-finder/database/score-queries";
import type { ClaudeClientFactory } from "@job-finder/anthropic-client/claude-client";
import {
  POSTING_READER_MODELS,
  readPosting,
} from "@job-finder/posting-reading/read-posting";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { checkPostingKnockouts } from "./knockout-check-step.ts";
import {
  lastReadOf,
  newReadOf,
  type PostingReader,
  textToRead,
} from "./posting-read-step.ts";
import { type PostingTask, readPostingTask } from "./posting-task.ts";

type DeepReadPostingDependencies = {
  readonly createClaudeClient: ClaudeClientFactory;
  readonly createTypeSafeClient: TypeSafeClientFactory;
  readonly dailyCapDollars: number;
};

// The owner's pick as the read starts (record 0139).
function arrivalReaderOf(database: Database): PostingReader {
  const model = POSTING_READER_MODELS[findPostingReader(database).reader];
  return {
    kind: "arrival",
    model,
    read: (client, posting) => readPosting(client, posting, model),
  };
}

// A read with nothing to check ends here, so it and the score's task are saved
// together or not at all.
function saveEndedRead(
  database: Database,
  now: Date,
  task: PostingTask,
  read: NewDeepRead,
): void {
  runInTransaction(database, () => {
    insertDeepRead(database, read);
    queueScoreAfterRead(database, task.postingId, now, task);
  });
}

// The second model's check comes after the done read is saved, and the score is
// queued after the check (record 0131). A run that finds the read goes on with
// what is missing.
export function createDeepReadPosting(
  dependencies: DeepReadPostingDependencies,
) {
  return async function deepReadPostingTask(
    database: Database,
    now: Date,
    payload: unknown,
  ): Promise<void> {
    const task = readPostingTask(payload, DEEP_READ_POSTING_TASK_KIND);
    const { postingId } = task;
    const pending = textToRead(database, postingId);
    if (pending === undefined) {
      return;
    }
    const textHash = postingTextHash(pending.description);
    if (!hasDoneDeepRead(database, postingId, textHash, "arrival")) {
      const read = await newReadOf(database, now, {
        ...dependencies,
        reader: arrivalReaderOf(database),
        task,
        pending,
      });
      if (read.state !== "done") {
        saveEndedRead(database, now, task, read);
        return;
      }
      insertDeepRead(database, read);
    }
    await checkPostingKnockouts(database, now, {
      ...dependencies,
      ...task,
      textHash,
      kind: "arrival",
      description: pending.description,
    });
    queueScoreAfterRead(database, postingId, now, task);
  };
}

// After the last try the job page says that the job could not be read (record
// 0083), and the score is queued. A done first read stays, and no read is
// added: the check may have failed.
export function failDeepReadPosting(
  database: Database,
  now: Date,
  payload: unknown,
  errorMessage: string,
): void {
  const task = readPostingTask(payload, DEEP_READ_POSTING_TASK_KIND);
  const pending = textToRead(database, task.postingId);
  if (pending === undefined) {
    return;
  }
  if (findArrivalRead(database, task.postingId)?.state === "done") {
    queueScoreAfterRead(database, task.postingId, now, task);
    return;
  }
  saveEndedRead(
    database,
    now,
    task,
    lastReadOf(arrivalReaderOf(database), now, pending, errorMessage),
  );
}
