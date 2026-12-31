import { type Database, runInTransaction } from "../database-connection.ts";
import { queueTask } from "../mail/task-queries.ts";

// The payload is JSON: {"boardJobId": <id>}.
export const SORT_BOARD_JOB_TASK_KIND = "sort_board_job";

// A source of jobs other than alert email.
export type JobBoard = "himalayas" | "hacker_news" | "company_board";

export type BoardJobState = "waiting" | "added" | "left_out" | "failed";

// Whole cents of the currency (an ISO 4217 code). A single figure is both ends.
export type BoardSalary = {
  readonly minimumCents: number;
  readonly maximumCents: number;
  readonly period: "year" | "hour";
  readonly currency: string;
};

export type BoardJobRow = {
  readonly id: number;
  readonly board: JobBoard;
  // The board's own name for the job.
  readonly board_key: string;
  readonly url: string;
  readonly title: string | null;
  readonly company: string | null;
  readonly location_text: string | null;
  readonly salary_minimum_cents: number | null;
  readonly salary_maximum_cents: number | null;
  readonly salary_period: "year" | "hour" | null;
  readonly salary_currency: string | null;
  readonly description: string | null;
  readonly posted_at: string | null;
  readonly found_at: string;
  readonly state: BoardJobState;
  // JSON of the sort's answer, null until there is one.
  readonly answer: string | null;
};

export type NewBoardJob = {
  readonly board: JobBoard;
  readonly boardKey: string;
  readonly url: string;
  readonly title: string | undefined;
  readonly company: string | undefined;
  readonly locationText: string | undefined;
  readonly salary: BoardSalary | undefined;
  readonly description: string | undefined;
  readonly postedAt: string | undefined;
};

// What a company's own board says of a job, with what a posting needs.
export type FullBoardJob = {
  readonly title: string;
  readonly company: string;
  readonly locationText: string | undefined;
  readonly salary: BoardSalary | undefined;
  readonly description: string;
  readonly postedAt: string | undefined;
};

// The four salary columns, in the order a statement names them.
function salaryValues(salary: BoardSalary | undefined) {
  return salary === undefined
    ? [null, null, null, null]
    : [
        salary.minimumCents,
        salary.maximumCents,
        salary.period,
        salary.currency,
      ];
}

function insertRow(
  database: Database,
  job: NewBoardJob,
  foundAt: string,
): { id: number } | undefined {
  return database
    .prepare(
      `INSERT INTO board_job
         (board, board_key, url, title, company, location_text,
          salary_minimum_cents, salary_maximum_cents, salary_period,
          salary_currency, description, posted_at, found_at, state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting')
       ON CONFLICT (board, board_key) DO NOTHING
       RETURNING id`,
    )
    .get(
      job.board,
      job.boardKey,
      job.url,
      job.title ?? null,
      job.company ?? null,
      job.locationText ?? null,
      ...salaryValues(job.salary),
      job.description ?? null,
      job.postedAt ?? null,
      foundAt,
    ) as { id: number } | undefined;
}

// Stores a new job as waiting and queues its sort. False, with nothing stored,
// when the board has listed that key before.
export function insertBoardJob(
  database: Database,
  job: NewBoardJob,
  now: Date,
): boolean {
  return runInTransaction(database, () => {
    const row = insertRow(database, job, now.toISOString());
    if (row === undefined) {
      return false;
    }
    queueTask(
      database,
      SORT_BOARD_JOB_TASK_KIND,
      { boardJobId: row.id },
      now,
      now,
    );
    return true;
  });
}

// Writes what a company's own board says of a job over what was stored.
export function storeFullJob(
  database: Database,
  boardJobId: number,
  job: FullBoardJob,
): void {
  database
    .prepare(
      `UPDATE board_job
          SET title = ?, company = ?, location_text = ?,
              salary_minimum_cents = ?, salary_maximum_cents = ?,
              salary_period = ?, salary_currency = ?, description = ?,
              posted_at = ?
        WHERE id = ?`,
    )
    .run(
      job.title,
      job.company,
      job.locationText ?? null,
      ...salaryValues(job.salary),
      job.description,
      job.postedAt ?? null,
      boardJobId,
    );
}

// Queues a new sort for each Hacker News post still waiting or failed, written
// since the moment given and with no sort to come, and sets it to waiting. Such
// a post can be added only by a model, which alone knows its roles.
export function queueUnsortedPosts(
  database: Database,
  writtenSince: Date,
  now: Date,
): void {
  runInTransaction(database, () => {
    const posts = database
      .prepare(
        `SELECT id FROM board_job
          WHERE board = 'hacker_news' AND state IN ('waiting', 'failed')
            AND posted_at >= ?
            AND NOT EXISTS (
              SELECT 1 FROM task
               WHERE kind = ? AND status IN ('queued', 'running')
                 AND json_extract(payload, '$.boardJobId') = board_job.id)
          ORDER BY id`,
      )
      .all(writtenSince.toISOString(), SORT_BOARD_JOB_TASK_KIND) as {
      id: number;
    }[];
    for (const { id } of posts) {
      database
        .prepare("UPDATE board_job SET state = 'waiting' WHERE id = ?")
        .run(id);
      queueTask(
        database,
        SORT_BOARD_JOB_TASK_KIND,
        { boardJobId: id },
        now,
        now,
      );
    }
  });
}

export function findBoardJob(
  database: Database,
  boardJobId: number,
): BoardJobRow | undefined {
  return database
    .prepare("SELECT * FROM board_job WHERE id = ?")
    .get(boardJobId) as BoardJobRow | undefined;
}

// Ends a job's wait. The answer is the sort's, when there was one.
export function settleBoardJob(
  database: Database,
  boardJobId: number,
  state: Exclude<BoardJobState, "waiting">,
  answer?: object,
): void {
  database
    .prepare("UPDATE board_job SET state = ?, answer = ? WHERE id = ?")
    .run(
      state,
      answer === undefined ? null : JSON.stringify(answer),
      boardJobId,
    );
}
