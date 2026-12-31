import { createHash } from "node:crypto";
import { type Database, runInTransaction } from "../database-connection.ts";
import {
  hasOpenPostingTask,
  hasPostingTask,
  queuePostingTaskNow,
  queueTask,
} from "../mail/task-queries.ts";
import { queueProfileFilterTask } from "../profile/profile-filter-task.ts";
import { hasFilteredVerdict } from "./filter-verdict-queries.ts";
import { findListing } from "./listing-queries.ts";
import { hasOwnerText, isReadOfTextInUseSql } from "./owner-text-rules.ts";
import {
  DEEP_READ_POSTING_TASK_KIND,
  readInUseIdSql,
} from "./posting-read-columns.ts";
import { isPostingDismissed, isPostingSaved } from "./saved-job-queries.ts";
import { isPostingTooOld } from "./score-queries.ts";

const LAST_ERROR_LIMIT = 500;

export type DeepReadState = "done" | "too_short" | "over_budget" | "failed";

// The read made as a posting arrived, or the one a save asked for (0136).
export type DeepReadKind = "arrival" | "save";

export const FRAMEWORK_LEADS = ["react", "vue", "both", "neither"] as const;

export type FrameworkLead = (typeof FRAMEWORK_LEADS)[number];

export const JOB_GROUPS = [
  "senior_frontend",
  "staff_frontend",
  "design_systems_and_platform",
  "full_stack",
  "product_and_growth",
] as const;

export type JobGroup = (typeof JOB_GROUPS)[number];

// What only a save read answers.
export type SaveReadFacts = {
  readonly frameworkLead: FrameworkLead;
  readonly jobGroup: JobGroup;
  // Null when the title given is not fit to print.
  readonly cleanTitle: string | null;
};

export type AskKind = "technology" | "duty" | "people";

export type AskLabel = "critical" | "required" | "preferred" | "mentioned";

// Something a person must have or be before they can be hired, in the
// posting's own words.
export type KnockoutKind = "years" | "degree" | "other";

export type Knockout = {
  readonly kind: KnockoutKind;
  readonly asked: string;
  // Set only for years.
  readonly minimumYears: number | null;
  readonly quote: string;
};

export type Instruction = {
  readonly kind: "how_to_apply" | "suspicious";
  readonly quote: string;
};

export type DeepReadRow = {
  readonly id: number;
  readonly posting_id: number;
  readonly kind: DeepReadKind;
  readonly state: DeepReadState;
  readonly model: string;
  readonly skill_list_version: number;
  readonly text_hash: string;
  // Null unless the state is done, as are knockouts and instructions.
  readonly is_ai_focused: 0 | 1 | null;
  // JSON of an array of Knockout.
  readonly knockouts: string | null;
  // JSON of an array of Instruction.
  readonly instructions: string | null;
  // Null unless the state is failed.
  readonly last_error: string | null;
  // These three are null unless the read is a done one of kind save.
  readonly framework_lead: FrameworkLead | null;
  readonly job_group: JobGroup | null;
  readonly clean_title: string | null;
  readonly created_at: string;
};

export type AskRow = {
  readonly id: number;
  readonly deep_read_id: number;
  readonly position: number;
  readonly name: string;
  readonly is_other: 0 | 1;
  readonly kind: AskKind;
  readonly label: AskLabel;
  // JSON of an array of the posting's exact words.
  readonly quotes: string;
};

export type NewAsk = {
  readonly name: string;
  readonly isOther: boolean;
  readonly kind: AskKind;
  readonly label: AskLabel;
  readonly quotes: readonly string[];
};

type ReadOfText = {
  readonly postingId: number;
  // "arrival" when left out.
  readonly kind?: DeepReadKind;
  readonly model: string;
  readonly skillListVersion: number;
  readonly textHash: string;
  readonly createdAt: string;
};

export type NewDeepRead = ReadOfText &
  (
    | ({
        readonly state: "done";
        readonly isAiFocused: boolean;
        readonly knockouts: readonly Knockout[];
        readonly instructions: readonly Instruction[];
        // In the order of the read.
        readonly asks: readonly NewAsk[];
      } & Partial<SaveReadFacts>)
    | { readonly state: "failed"; readonly lastError: string }
    | { readonly state: "too_short" | "over_budget" }
  );

export type PostingRead = {
  readonly latest: DeepReadRow;
  readonly asks: readonly AskRow[];
};

// The knockouts of a done read, and none for another.
export function knockoutsOf({
  knockouts,
}: Pick<DeepReadRow, "knockouts">): readonly Knockout[] {
  return JSON.parse(knockouts ?? "[]") as Knockout[];
}

// The posting's exact words behind an ask.
export function quotesOf({
  quotes,
}: Pick<AskRow, "quotes">): readonly string[] {
  return JSON.parse(quotes) as readonly string[];
}

export function postingTextHash(description: string): string {
  return createHash("sha256").update(description).digest("hex");
}

// The values of the columns that only one state fills.
function stateColumns(read: NewDeepRead) {
  if (read.state === "done") {
    return [
      read.isAiFocused ? 1 : 0,
      JSON.stringify(read.knockouts),
      JSON.stringify(read.instructions),
      null,
      read.frameworkLead ?? null,
      read.jobGroup ?? null,
      read.cleanTitle ?? null,
    ];
  }
  const lastError =
    read.state === "failed" ? read.lastError.slice(0, LAST_ERROR_LIMIT) : null;
  return [null, null, null, lastError, null, null, null];
}

function insertAsks(
  database: Database,
  deepReadId: number,
  asks: readonly NewAsk[],
): void {
  const insert = database.prepare(
    `INSERT INTO ask
       (deep_read_id, position, name, is_other, kind, label, quotes)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [position, ask] of asks.entries()) {
    insert.run(
      deepReadId,
      position,
      ask.name,
      ask.isOther ? 1 : 0,
      ask.kind,
      ask.label,
      JSON.stringify(ask.quotes),
    );
  }
}

// A second done or too_short read of one kind of the same text adds nothing.
// A done one of a saved posting queues the sorting under the profile's filters.
// Returns the id of the read it added.
export function insertDeepRead(
  database: Database,
  read: NewDeepRead,
): number | undefined {
  return runInTransaction(database, () => {
    const added = database
      .prepare(
        `INSERT INTO deep_read
           (posting_id, kind, state, model, skill_list_version, text_hash,
            created_at, is_ai_focused, knockouts, instructions, last_error,
            framework_lead, job_group, clean_title)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING
         RETURNING id`,
      )
      .get(
        read.postingId,
        read.kind ?? "arrival",
        read.state,
        read.model,
        read.skillListVersion,
        read.textHash,
        read.createdAt,
        ...stateColumns(read),
      ) as { id: number } | undefined;
    if (added !== undefined && read.state === "done") {
      insertAsks(database, added.id, read.asks);
      if (isPostingSaved(database, read.postingId)) {
        queueProfileFilterTask(database, new Date(read.createdAt), {
          isBudgetIgnored: false,
        });
      }
    }
    return added?.id;
  });
}

function withAsks(database: Database, latest: DeepReadRow): PostingRead {
  const asks = database
    .prepare("SELECT * FROM ask WHERE deep_read_id = ? ORDER BY position")
    .all(latest.id) as AskRow[];
  return { latest, asks };
}

export function findDeepRead(
  database: Database,
  deepReadId: number,
): PostingRead | undefined {
  const row = database
    .prepare("SELECT * FROM deep_read WHERE id = ?")
    .get(deepReadId) as DeepReadRow | undefined;
  return row === undefined ? undefined : withAsks(database, row);
}

// The read in use with its asks, or, with none, the newest arrival row of any
// state (record 0136). A read of another text than the owner's does not count.
export function findPostingRead(
  database: Database,
  postingId: number,
): PostingRead | undefined {
  const latest = database
    .prepare(`SELECT * FROM deep_read WHERE id = ${readInUseIdSql("?")}`)
    .get(postingId) as DeepReadRow | undefined;
  return latest === undefined ? undefined : withAsks(database, latest);
}

// The done read of one kind of one text, with its asks, unless the owner has
// since given another text.
export function findDoneDeepRead(
  database: Database,
  postingId: number,
  textHash: string,
  kind: DeepReadKind,
): PostingRead | undefined {
  const row = database
    .prepare(
      `SELECT * FROM deep_read
        WHERE posting_id = ? AND text_hash = ? AND kind = ?
          AND state = 'done' AND ${isReadOfTextInUseSql("deep_read")}`,
    )
    .get(postingId, textHash, kind) as DeepReadRow | undefined;
  return row === undefined ? undefined : withAsks(database, row);
}

// The read a posting got as it arrived: its newest done one, or else its newest
// row. The first read's task looks at no other.
export function findArrivalRead(
  database: Database,
  postingId: number,
): DeepReadRow | undefined {
  return database
    .prepare(
      `SELECT * FROM deep_read
        WHERE posting_id = ? AND kind = 'arrival'
          AND ${isReadOfTextInUseSql("deep_read")}
        ORDER BY state = 'done' DESC, id DESC LIMIT 1`,
    )
    .get(postingId) as DeepReadRow | undefined;
}

export function hasDoneDeepRead(
  database: Database,
  postingId: number,
  textHash: string,
  kind: DeepReadKind = "arrival",
): boolean {
  return (
    database
      .prepare(
        `SELECT 1 FROM deep_read
          WHERE posting_id = ? AND text_hash = ? AND kind = ?
            AND state = 'done'`,
      )
      .get(postingId, textHash, kind) !== undefined
  );
}

export function hasOpenDeepReadTask(
  database: Database,
  postingId: number,
): boolean {
  return hasOpenPostingTask(database, DEEP_READ_POSTING_TASK_KIND, postingId);
}

// It needs no profile. Returns whether it queued the task.
export function queueDeepReadForPassedPosting(
  database: Database,
  postingId: number,
  now: Date,
): boolean {
  if (
    hasFilteredVerdict(database, postingId) ||
    isPostingDismissed(database, postingId) ||
    isPostingTooOld(database, postingId, now) ||
    findArrivalRead(database, postingId) !== undefined ||
    hasPostingTask(database, DEEP_READ_POSTING_TASK_KIND, postingId)
  ) {
    return false;
  }
  queueTask(database, DEEP_READ_POSTING_TASK_KIND, { postingId }, now, now);
  return true;
}

// The owner replaced the text, so it is read past the monthly allowance (record
// 0133), whatever the posting's age and earlier tasks.
export function queueDeepReadForReplacement(
  database: Database,
  postingId: number,
  now: Date,
): void {
  queuePostingTaskNow(database, DEEP_READ_POSTING_TASK_KIND, postingId, now, {
    isBudgetIgnored: true,
  });
}

// The owner asked for this read, so the call runs past the monthly allowance
// (record 0082). The posting's age does not matter.
export function queueDeepReadOnRequest(
  database: Database,
  postingId: number,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    if (
      (findListing(database, postingId)?.read_status !== "read" &&
        !hasOwnerText(database, postingId)) ||
      isPostingDismissed(database, postingId) ||
      hasOpenDeepReadTask(database, postingId) ||
      findPostingRead(database, postingId)?.latest.state === "done"
    ) {
      return false;
    }
    queueTask(
      database,
      DEEP_READ_POSTING_TASK_KIND,
      { postingId, ignoreBudget: true },
      now,
      now,
    );
    return true;
  });
}
