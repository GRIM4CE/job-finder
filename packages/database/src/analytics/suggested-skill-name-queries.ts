import { daysBefore } from "@job-finder/utilities/moments";
import { type Database, runInTransaction } from "../database-connection.ts";
import {
  COUNTED_TABLES_SQL,
  IS_COUNTED_SQL,
  type PostingAsk,
} from "../jobs/posting-ask-queries.ts";
import { readInUseIdSql } from "../jobs/posting-read-columns.ts";
import { DISMISSED_STATUS } from "../jobs/saved-job-statuses.ts";

// The weekly grouping of the asks named "other" (record 0139).
export const SUGGEST_SKILL_NAMES_TASK_KIND = "suggest_skill_names";

const DAYS_PER_WEEK = 7;
const MINUTES_PER_DAY = 1440;

export const SUGGEST_SKILL_NAMES_INTERVAL_MINUTES =
  DAYS_PER_WEEK * MINUTES_PER_DAY;

// How old a read may be for its asks to be grouped.
const GROUPED_READ_DAYS = 56;

export type OtherAsk = {
  readonly id: number;
  readonly postingId: number;
  readonly name: string;
  // The first of the posting's quotes.
  readonly quote: string;
};

// The asks named "other" of each posting's read in use, the newest read first.
export function listOtherAsks(database: Database, now: Date): OtherAsk[] {
  return database
    .prepare(
      `SELECT ask.id, deep_read.posting_id AS postingId, ask.name,
              json_extract(ask.quotes, '$[0]') AS quote
         FROM deep_read
         JOIN ask ON ask.deep_read_id = deep_read.id
        WHERE ask.is_other = 1
          AND deep_read.created_at >= ?
          AND deep_read.id = ${readInUseIdSql("deep_read.posting_id")}
        ORDER BY deep_read.created_at DESC, deep_read.id DESC, ask.position`,
    )
    .all(daysBefore(now, GROUPED_READ_DAYS).toISOString()) as OtherAsk[];
}

export type NewSuggestedSkillName = {
  readonly name: string;
  readonly askIds: readonly number[];
};

// One run of the grouping: its rows share one time, and are saved together.
export function insertSuggestedSkillNames(
  database: Database,
  run: {
    readonly names: readonly NewSuggestedSkillName[];
    readonly skillListVersion: number;
    readonly suggestedAt: string;
  },
): void {
  const { names, skillListVersion, suggestedAt } = run;
  runInTransaction(database, () => {
    const insert = database.prepare(
      `INSERT INTO suggested_skill_name
         (name, ask_ids, skill_list_version, suggested_at)
       VALUES (?, ?, ?, ?)`,
    );
    for (const { name, askIds } of names) {
      insert.run(name, JSON.stringify(askIds), skillListVersion, suggestedAt);
    }
  });
}

// One ask a suggested name stands for, with what its posting shows.
export type SuggestedAsk = {
  readonly postingId: number;
  readonly company: string;
  // The text in use, as the job page reads it.
  readonly description: string;
  readonly quotes: readonly string[];
};

export type SuggestedSkillName = {
  readonly name: string;
  // The asks of the newest read first, and those of one read in its order.
  readonly asks: readonly SuggestedAsk[];
};

type SuggestedAskRow = Omit<SuggestedAsk, "quotes"> & {
  readonly nameId: number;
  readonly name: string;
  readonly quotes: string;
};

// The names of the newest run for one version of the skill list.
export function listSuggestedSkillNames(
  database: Database,
  skillListVersion: number,
): SuggestedSkillName[] {
  const rows = database
    .prepare(
      `SELECT suggested.id AS nameId, suggested.name,
              posting.id AS postingId, posting.company,
              IFNULL(owner_listing.description, listing.description)
                AS description,
              ask.quotes
         FROM suggested_skill_name AS suggested
         JOIN json_each(suggested.ask_ids) AS wanted
         JOIN ask ON ask.id = wanted.value
         JOIN deep_read ON deep_read.id = ask.deep_read_id
         JOIN posting ON posting.id = deep_read.posting_id
         LEFT JOIN listing ON listing.posting_id = posting.id
         LEFT JOIN owner_listing ON owner_listing.posting_id = posting.id
        WHERE suggested.skill_list_version = :version
          AND suggested.suggested_at =
              (SELECT max(suggested_at) FROM suggested_skill_name
                WHERE skill_list_version = :version)
        ORDER BY suggested.id, deep_read.created_at DESC, deep_read.id DESC,
                 ask.position`,
    )
    .all({ version: skillListVersion }) as SuggestedAskRow[];
  return [...Map.groupBy(rows, (row) => row.nameId).values()].map((asks) => ({
    name: asks[0].name,
    asks: asks.map(({ postingId, company, description, quotes }) => ({
      postingId,
      company,
      description: description ?? "",
      quotes: JSON.parse(quotes) as readonly string[],
    })),
  }));
}

// One ask named "other", with one suggestion that holds it.
export type SuggestedPostingAsk = PostingAsk & {
  readonly askId: number;
  readonly suggestionId: number;
  readonly suggestedName: string;
  readonly suggestedAt: string;
};

// The "other" asks of the counted postings, once for each suggestion of any run
// that holds one (record 0182). A posting's asks are in the read's order.
export function listSuggestedPostingAsks(
  database: Database,
): SuggestedPostingAsk[] {
  return database
    .prepare(
      `SELECT posting.id AS postingId, ask.kind, ask.name, ask.label,
              ask.quotes, ask.id AS askId, suggested.id AS suggestionId,
              suggested.name AS suggestedName,
              suggested.suggested_at AS suggestedAt
         FROM ${COUNTED_TABLES_SQL}
         JOIN ask ON ask.deep_read_id = deep_read.id AND ask.is_other = 1
         JOIN suggested_skill_name AS suggested
         JOIN json_each(suggested.ask_ids) AS wanted ON wanted.value = ask.id
        WHERE ${IS_COUNTED_SQL}
        ORDER BY posting.id DESC, ask.position, suggested.id`,
    )
    .all(DISMISSED_STATUS) as SuggestedPostingAsk[];
}
