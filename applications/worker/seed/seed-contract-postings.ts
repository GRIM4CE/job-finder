import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import type { Database } from "@job-finder/database/database-connection";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { createDeepReadPosting } from "../deep-read-posting-handler.ts";
import { createFilterPosting } from "../filter-posting-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { runTasksOfPosting } from "./run-due-tasks.ts";
import { finishWrittenTasks } from "./seed-postings.ts";
import { type ReadPostingSpec, seedReadPosting } from "./seed-read-posting.ts";

const DAILY_CAP_DOLLARS = 5;
const REMOTE = "Remote, United States";

// The fake TypeSafe client marks a description that says "month contract".
const CONTRACT_POSTINGS: readonly ReadPostingSpec[] = [
  {
    company: "Juniper Freightworks",
    title: "Frontend Engineer (Contract)",
    location: REMOTE,
    hoursOld: 6,
    score: { canDo: 85, wantIt: 74, worthApplying: 79 },
    contractLine: "This is a 6 month contract, with a chance to extend.",
  },
  {
    company: "Kestrel Learning",
    title: "UI Engineer, 12 Month Contract",
    location: REMOTE,
    hoursOld: 19,
    score: { canDo: 72, wantIt: 66, worthApplying: 68 },
    contractLine: "We hire for this role on a 12 month contract.",
  },
];

const dependencies = {
  createClaudeClient: createFakeClaudeClient,
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: DAILY_CAP_DOLLARS,
};

const HANDLERS: TaskHandlers = {
  [FILTER_POSTING_TASK_KIND]: createFilterPosting(dependencies),
  [DEEP_READ_POSTING_TASK_KIND]: createDeepReadPosting(dependencies),
};

// Their marks come from the filter task, as the worker would have set them. The
// scores are written, so the score tasks their reads queued are finished.
export async function seedContractPostings(
  database: Database,
  profileVersionId: number,
): Promise<void> {
  for (const spec of CONTRACT_POSTINGS) {
    const { id } = seedReadPosting(database, profileVersionId, spec);
    await runTasksOfPosting(database, HANDLERS, id);
  }
  finishWrittenTasks(database);
}
