import { UnusableAnswerError } from "@job-finder/anthropic-client/ask-claude";
import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import {
  FRAMEWORK_LEADS,
  type FrameworkLead,
  JOB_GROUPS,
  type JobGroup,
  type SaveReadFacts,
} from "@job-finder/database/deep-read-queries";
import { isObject } from "@job-finder/utilities/type-checks";
import {
  askForReading,
  isOneOf,
  type PostingReading,
  type ReadablePosting,
} from "./read-posting.ts";
import { SAVE_READ_SCHEMA, SAVE_READ_SYSTEM_PROMPT } from "./reading-prompt.ts";

export const SAVED_POSTING_READ_MODEL = "claude-opus-5-6";

// The title is printed on a resume later, and the posting it comes from is
// untrusted, so it holds only letters, spaces and hyphens.
const PRINTABLE_TITLE = /^[\p{L} -]{1,80}$/u;

export type SavedPostingReading = PostingReading & SaveReadFacts;

type AnswerFacts = {
  readonly framework_lead: FrameworkLead;
  readonly job_group: JobGroup;
  readonly clean_title: string;
};

function isAnswerFacts(value: unknown): value is AnswerFacts {
  return (
    isObject(value) &&
    isOneOf(FRAMEWORK_LEADS, value.framework_lead) &&
    isOneOf(JOB_GROUPS, value.job_group) &&
    typeof value.clean_title === "string"
  );
}

function factsOf(answer: unknown): SaveReadFacts {
  if (!isAnswerFacts(answer)) {
    throw new UnusableAnswerError("Claude's answer is not a save read.");
  }
  const title = answer.clean_title.trim();
  return {
    frameworkLead: answer.framework_lead,
    jobGroup: answer.job_group,
    cleanTitle: PRINTABLE_TITLE.test(title) ? title : null,
  };
}

// The first read with a stronger model, which also says how the job is to be
// presented (record 0136). Throws UnusableAnswerError as readPosting does.
export async function readSavedPosting(
  client: ClaudeClient,
  posting: ReadablePosting,
): Promise<SavedPostingReading> {
  const { answer, reading } = await askForReading(client, posting, {
    feature: "deep_read_on_save",
    model: SAVED_POSTING_READ_MODEL,
    system: SAVE_READ_SYSTEM_PROMPT,
    schema: SAVE_READ_SCHEMA,
  });
  return { ...reading, ...factsOf(answer) };
}
