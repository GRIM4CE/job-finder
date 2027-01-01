import type { Database } from "@job-finder/database/database-connection";
import {
  claimDueTask,
  completeTask,
  failTask,
  scheduleTask,
  type TaskRow,
} from "@job-finder/database/task-queries";
import {
  MAIL_POLL_INTERVAL_MINUTES,
  POLL_MAIL_TASK_KIND,
} from "@job-finder/gmail-client/gmail-client";
import {
  CLOSE_SILENT_APPLICATIONS_INTERVAL_MINUTES,
  CLOSE_SILENT_APPLICATIONS_TASK_KIND,
} from "@job-finder/database/silent-applications";
import { READ_LISTING_TASK_KIND } from "@job-finder/database/listing-queries";
import { READ_OWNER_LISTING_TASK_KIND } from "@job-finder/database/owner-listing-queries";
import { READ_POSTED_TIME_TASK_KIND } from "@job-finder/database/posted-time-queries";
import {
  SUGGEST_SKILL_NAMES_INTERVAL_MINUTES,
  SUGGEST_SKILL_NAMES_TASK_KIND,
} from "@job-finder/database/suggested-skill-name-queries";
import {
  CHECK_COMPANY_BOARDS_INTERVAL_MINUTES,
  CHECK_COMPANY_BOARDS_TASK_KIND,
} from "@job-finder/company-board-client/company-board-client";
import {
  CHECK_HIMALAYAS_INTERVAL_MINUTES,
  CHECK_HIMALAYAS_TASK_KIND,
} from "@job-finder/himalayas-client/himalayas-client";
import {
  CHECK_HACKER_NEWS_INTERVAL_MINUTES,
  CHECK_HACKER_NEWS_TASK_KIND,
} from "@job-finder/hacker-news-client/hacker-news-client";
import { errorMessage } from "@job-finder/utilities/error-message";
import { addressOfRead } from "./read-listing-handler.ts";
import { addressOfOwnerRead } from "./read-owner-listing-handler.ts";
import type { SiteGap } from "./site-gap.ts";

// The tasks run at intervals, each only by a worker that handles it.
const TIMED_TASKS = [
  [
    CLOSE_SILENT_APPLICATIONS_TASK_KIND,
    CLOSE_SILENT_APPLICATIONS_INTERVAL_MINUTES,
  ],
  [SUGGEST_SKILL_NAMES_TASK_KIND, SUGGEST_SKILL_NAMES_INTERVAL_MINUTES],
  [CHECK_HIMALAYAS_TASK_KIND, CHECK_HIMALAYAS_INTERVAL_MINUTES],
  [CHECK_HACKER_NEWS_TASK_KIND, CHECK_HACKER_NEWS_INTERVAL_MINUTES],
  [CHECK_COMPANY_BOARDS_TASK_KIND, CHECK_COMPANY_BOARDS_INTERVAL_MINUTES],
] as const;

// The payload is whatever was queued, parsed but not checked: a handler checks
// its shape.
export type TaskHandler = (
  database: Database,
  now: Date,
  payload: unknown,
) => Promise<void>;

export type TaskHandlers = Readonly<Record<string, TaskHandler>>;

// Each asks a site for a page, so each keeps to its gap.
const PAGE_READING_KINDS: readonly string[] = [
  READ_OWNER_LISTING_TASK_KIND,
  READ_LISTING_TASK_KIND,
  READ_POSTED_TIME_TASK_KIND,
];

// It runs in the transaction that fails the task, so it is synchronous, and it
// reads the payload before it writes anything.
export type FailureStep = (
  database: Database,
  now: Date,
  payload: unknown,
  errorMessage: string,
) => void;

export type FailureSteps = Readonly<Record<string, FailureStep>>;

// Settings shows a task's last_error, and a message from Google or the network
// can be long.
const LAST_ERROR_LIMIT = 500;

// "failed" includes a task that was queued for another try.
type TickOutcome = "idle" | "done" | "failed";

function messageOf(error: unknown): string {
  return errorMessage(error).slice(0, LAST_ERROR_LIMIT);
}

// A step that throws is logged and dropped: the task stays failed, so the
// worker never meets the same error on every tick.
function runFailureStep(
  database: Database,
  now: Date,
  steps: FailureSteps,
  task: TaskRow,
): void {
  const step = Object.hasOwn(steps, task.kind) ? steps[task.kind] : undefined;
  try {
    step?.(database, now, JSON.parse(task.payload), task.last_error ?? "");
  } catch (error) {
    console.error(
      `Job Finder worker could not finish failed task ${task.id}. ${messageOf(error)}`,
    );
  }
}

async function runHandler(
  database: Database,
  now: Date,
  handlers: TaskHandlers,
  task: TaskRow,
  steps: FailureSteps,
): Promise<TickOutcome> {
  try {
    await handlers[task.kind](database, now, JSON.parse(task.payload));
  } catch (error) {
    failTask(database, task, messageOf(error), now, (failed) => {
      runFailureStep(database, now, steps, failed);
    });
    return "failed";
  }
  completeTask(database, task, now);
  return "done";
}

// The owner's read asks for its own link, and the others for the posting's page.
function addressOfTask(database: Database, task: TaskRow): string | null {
  return task.kind === READ_OWNER_LISTING_TASK_KIND
    ? addressOfOwnerRead(database, task.payload)
    : addressOfRead(database, task.payload);
}

// A link the owner gave is not held by a pause: they are waiting on the page.
function isReadHeld(
  database: Database,
  task: TaskRow,
  siteGap: SiteGap,
  now: Date,
): boolean {
  if (!PAGE_READING_KINDS.includes(task.kind)) {
    return false;
  }
  const address = addressOfTask(database, task);
  return (
    siteGap.isHeld(address, now) ||
    (task.kind !== READ_OWNER_LISTING_TASK_KIND &&
      siteGap.isPaused(address, now))
  );
}

// A handler's error is recorded on its task; any other error is thrown. A task
// of a kind with no handler here is left for a newer worker. Kinds are taken in
// the order of the handlers, and a read inside its site's gap or pause is passed over.
export async function runTick(
  database: Database,
  now: Date,
  handlers: TaskHandlers,
  steps: FailureSteps = {},
  siteGap?: SiteGap,
): Promise<TickOutcome> {
  scheduleTask(database, POLL_MAIL_TASK_KIND, MAIL_POLL_INTERVAL_MINUTES, now);
  for (const [kind, intervalMinutes] of TIMED_TASKS) {
    if (Object.hasOwn(handlers, kind)) {
      scheduleTask(database, kind, intervalMinutes, now);
    }
  }
  const task = claimDueTask(
    database,
    now,
    Object.keys(handlers),
    (failed) => {
      runFailureStep(database, now, steps, failed);
    },
    (candidate) =>
      siteGap !== undefined && isReadHeld(database, candidate, siteGap, now),
  );
  return task === undefined
    ? "idle"
    : runHandler(database, now, handlers, task, steps);
}
