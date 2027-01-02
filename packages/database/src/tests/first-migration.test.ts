import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  type Database,
  IN_MEMORY_DATABASE,
  openDatabase,
} from "../database-connection.ts";
import { MIGRATIONS_FOLDER, migrateDatabase } from "../migration-runner.ts";

let database: Database;

beforeEach(() => {
  database = openDatabase(IN_MEMORY_DATABASE);
  migrateDatabase(database, MIGRATIONS_FOLDER);
});

afterEach(() => {
  database.close();
});

type Column = {
  name: string;
  type: string;
  notnull: number;
  pk: number;
};

function columnsOf(table: string): Column[] {
  return database
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => {
      const column = row as Column;
      return {
        name: column.name,
        type: column.type,
        notnull: column.notnull,
        pk: column.pk,
      };
    });
}

function uniqueColumnsOf(table: string): string[] {
  const indexes = database.prepare(`PRAGMA index_list(${table})`).all() as {
    name: string;
    unique: number;
  }[];
  return indexes
    .filter((index) => index.unique === 1)
    .flatMap((index) =>
      (
        database.prepare(`PRAGMA index_info(${index.name})`).all() as {
          name: string;
        }[]
      ).map((column) => column.name),
    );
}

describe("the first migration", () => {
  test("creates the passkey table with its columns", () => {
    expect(columnsOf("passkey")).toEqual([
      { name: "id", type: "INTEGER", notnull: 0, pk: 1 },
      { name: "credential_id", type: "TEXT", notnull: 1, pk: 0 },
      { name: "public_key", type: "BLOB", notnull: 1, pk: 0 },
      { name: "sign_count", type: "INTEGER", notnull: 1, pk: 0 },
      { name: "transports", type: "TEXT", notnull: 0, pk: 0 },
      { name: "name", type: "TEXT", notnull: 1, pk: 0 },
      { name: "created_at", type: "TEXT", notnull: 1, pk: 0 },
      { name: "last_used_at", type: "TEXT", notnull: 0, pk: 0 },
    ]);
    expect(uniqueColumnsOf("passkey")).toEqual(["credential_id"]);
  });

  test("creates the session table with its columns and its passkey reference", () => {
    expect(columnsOf("session")).toEqual([
      { name: "id", type: "INTEGER", notnull: 0, pk: 1 },
      { name: "token_hash", type: "TEXT", notnull: 1, pk: 0 },
      { name: "passkey_id", type: "INTEGER", notnull: 1, pk: 0 },
      { name: "created_at", type: "TEXT", notnull: 1, pk: 0 },
      { name: "last_seen_at", type: "TEXT", notnull: 1, pk: 0 },
      { name: "expires_at", type: "TEXT", notnull: 1, pk: 0 },
      { name: "revoked_at", type: "TEXT", notnull: 0, pk: 0 },
    ]);
    expect(uniqueColumnsOf("session")).toEqual(["token_hash"]);
    const references = database
      .prepare("PRAGMA foreign_key_list(session)")
      .all()
      .map((row) => ({ table: row.table, from: row.from, to: row.to }));
    expect(references).toEqual([
      { table: "passkey", from: "passkey_id", to: "id" },
    ]);
  });

  test("creates the webauthn_challenge table with its columns", () => {
    expect(columnsOf("webauthn_challenge")).toEqual([
      { name: "id", type: "INTEGER", notnull: 0, pk: 1 },
      { name: "challenge", type: "TEXT", notnull: 1, pk: 0 },
      { name: "purpose", type: "TEXT", notnull: 1, pk: 0 },
      { name: "expires_at", type: "TEXT", notnull: 1, pk: 0 },
    ]);
    expect(uniqueColumnsOf("webauthn_challenge")).toEqual(["challenge"]);
  });

  test("creates no other table than these, agency_check, ask, bank_bullet, bank_source, bank_version, board_fit, board_job, bullet_grade, cleared_skill, company_agency, contract_check, deep_read, device_invite, dismissed_role, email_message, filter_verdict, knockout_check, list_sort, listing, listing_try, mail_account, model_call, oauth_state, owner_contact, owner_listing, owner_note, posting, posting_filter_match, posting_reader, profile_filter_set, profile_version, read_comparison, resume, resume_ask, resume_bullet, resume_layout, resume_top_gap, review_archive, review_finding, saved_job, schema_migration, score, search_setting, sent_resume, sighting, skill_rating, status_event, suggested_role, suggested_skill_name, task, technology_pair, term_swap and weekly_goal", () => {
    const tables = database
      .prepare(
        "SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map((row) => row.name);
    expect(tables).toEqual([
      "agency_check",
      "ask",
      "bank_bullet",
      "bank_source",
      "bank_version",
      "board_fit",
      "board_job",
      "bullet_grade",
      "cleared_skill",
      "company_agency",
      "contract_check",
      "deep_read",
      "device_invite",
      "dismissed_role",
      "email_message",
      "filter_verdict",
      "knockout_check",
      "list_sort",
      "listing",
      "listing_try",
      "mail_account",
      "model_call",
      "oauth_state",
      "owner_contact",
      "owner_listing",
      "owner_note",
      "passkey",
      "posting",
      "posting_filter_match",
      "posting_reader",
      "profile_filter_set",
      "profile_version",
      "read_comparison",
      "resume",
      "resume_ask",
      "resume_bullet",
      "resume_layout",
      "resume_top_gap",
      "review_archive",
      "review_finding",
      "saved_job",
      "schema_migration",
      "score",
      "search_setting",
      "sent_resume",
      "session",
      "sighting",
      "skill_rating",
      "status_event",
      "suggested_role",
      "suggested_skill_name",
      "task",
      "technology_pair",
      "term_swap",
      "webauthn_challenge",
      "weekly_goal",
    ]);
  });
});
