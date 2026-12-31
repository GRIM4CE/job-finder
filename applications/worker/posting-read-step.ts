// What the first read and the save read do the same (records 0131, 0136): the
// text they take, and the row each ends in.
import type { Database } from "@job-finder/database/database-connection";
import {
  type DeepReadKind,
  type NewDeepRead,
  postingTextHash,
  type SaveReadFacts,
} from "@job-finder/database/deep-read-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import {
  findPostingById,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import { postingTextOf } from "@job-finder/database/posting-text";
import { isPostingDismissed } from "@job-finder/database/saved-job-queries";
import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import type {
  ClaudeClient,
  ClaudeClientFactory,
} from "@job-finder/anthropic-client/claude-client";
import { isCallOverBudget } from "@job-finder/anthropic-client/rolling-budget";
import type {
  PostingReading,
  ReadablePosting,
} from "@job-finder/posting-reading/read-posting";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import type { PostingTask } from "./posting-task.ts";

export type TextToRead = {
  readonly posting: PostingRow;
  readonly description: string;
};

export type PostingReader = {
  readonly kind: DeepReadKind;
  readonly model: string;
  readonly read: (
    client: ClaudeClient,
    posting: ReadablePosting,
  ) => Promise<PostingReading & Partial<SaveReadFacts>>;
};

// Undefined for a posting with no text and a dismissed one: there is nothing to
// read.
export function textToRead(
  database: Database,
  postingId: number,
): TextToRead | undefined {
  const text = postingTextOf(database, postingId);
  const posting = findPostingById(database, postingId);
  if (
    text === undefined ||
    posting === undefined ||
    isPostingDismissed(database, postingId)
  ) {
    return undefined;
  }
  return { posting, description: text.description };
}

// What every row of a read holds, whatever its state.
function readOf(
  { kind, model }: PostingReader,
  now: Date,
  { posting, description }: TextToRead,
) {
  return {
    postingId: posting.id,
    kind,
    model,
    skillListVersion: SKILL_LIST_VERSION,
    textHash: postingTextHash(description),
    createdAt: now.toISOString(),
  };
}

// A text too short to judge gets a too_short read and no other.
function isTooShort(description: string): boolean {
  return description.trim().length < SHORTEST_READABLE_DESCRIPTION;
}

// The row for a text whose task failed for the last time.
export function lastReadOf(
  reader: PostingReader,
  now: Date,
  pending: TextToRead,
  errorMessage: string,
): NewDeepRead {
  const read = readOf(reader, now, pending);
  return isTooShort(pending.description)
    ? { ...read, state: "too_short" }
    : { ...read, state: "failed", lastError: errorMessage };
}

// The posting is untrusted input to the prompt (record 0004). An answer that
// cannot be used is a failed read and is not tried again; any other error is
// thrown, so the tick tries again. The call is made outside any transaction.
async function answeredReadOf(
  client: ClaudeClient,
  reader: PostingReader,
  now: Date,
  pending: TextToRead,
): Promise<NewDeepRead> {
  const { posting, description } = pending;
  const read = readOf(reader, now, pending);
  try {
    const reading = await reader.read(client, {
      title: posting.title,
      company: posting.company,
      description,
    });
    return { ...read, state: "done", ...reading };
  } catch (error) {
    if (!(error instanceof UnusableAnswerError)) {
      throw error;
    }
    return { ...read, state: "failed", lastError: error.message };
  }
}

// The read of a text that has no done read of this kind yet, still to be saved.
export async function newReadOf(
  database: Database,
  now: Date,
  context: {
    readonly reader: PostingReader;
    readonly task: PostingTask;
    readonly pending: TextToRead;
    readonly dailyCapDollars: number;
    readonly createClaudeClient: ClaudeClientFactory;
  },
): Promise<NewDeepRead> {
  const { reader, task, pending, dailyCapDollars } = context;
  const { postingId, isBudgetIgnored } = task;
  if (isTooShort(pending.description)) {
    return { ...readOf(reader, now, pending), state: "too_short" };
  }
  if (isCallOverBudget(database, now, { isBudgetIgnored, dailyCapDollars })) {
    return { ...readOf(reader, now, pending), state: "over_budget" };
  }
  const client = context.createClaudeClient({ database, now, postingId });
  return answeredReadOf(client, reader, now, pending);
}
