import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findMailAccount,
  recordMailPoll,
  saveMailAccount,
  setMailAccountStatus,
} from "../mail-account-queries.ts";

const FIRST_SAVED = "2026-12-10T09:00:00.000Z";
const SECOND_SAVED = "2026-12-10T10:00:00.000Z";
const POLLED = "2026-12-10T09:30:00.000Z";
const LABEL = "Job alerts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

const POLLED_COUNT = 4;

function saveWithPoll(address: string): void {
  const saved = saveMailAccount(database, {
    address,
    refreshTokenEnc: new Uint8Array([1, 2, 3]),
    labelFilter: LABEL,
    savedAt: FIRST_SAVED,
  });
  recordMailPoll(database, saved.id, POLLED, POLLED_COUNT);
}

function accountCount(): number {
  const row = database
    .prepare("SELECT count(*) AS account_count FROM mail_account")
    .get() as { account_count: number };
  return row.account_count;
}

describe("findMailAccount", () => {
  test("returns undefined while no account is connected", () => {
    expect(findMailAccount(database)).toBeUndefined();
  });
});

describe("saveMailAccount", () => {
  test("inserts one row with the status ok when none exists", () => {
    const saved = saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([1, 2, 3]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    });

    expect(accountCount()).toBe(1);
    expect({
      ...saved,
      refresh_token_enc: [...saved.refresh_token_enc],
    }).toEqual({
      id: saved.id,
      provider: "gmail",
      address: "first@example.test",
      label_filter: LABEL,
      refresh_token_enc: [1, 2, 3],
      status: "ok",
      status_changed_at: FIRST_SAVED,
      last_polled_at: null,
      last_poll_new_messages: null,
      created_at: FIRST_SAVED,
    });
    expect(findMailAccount(database)?.id).toBe(saved.id);
  });

  test("keeps one row and its id on a second save, and replaces the address and token", () => {
    const first = saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([1, 2, 3]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    });
    database.prepare("UPDATE mail_account SET status = 'reauth_needed'").run();

    const second = saveMailAccount(database, {
      address: "second@example.test",
      refreshTokenEnc: new Uint8Array([9, 8]),
      labelFilter: LABEL,
      savedAt: SECOND_SAVED,
    });

    expect(accountCount()).toBe(1);
    expect(second.id).toBe(first.id);
    expect(second.address).toBe("second@example.test");
    expect([...second.refresh_token_enc]).toEqual([9, 8]);
    expect(second.status).toBe("ok");
    expect(second.status_changed_at).toBe(SECOND_SAVED);
    expect(second.created_at).toBe(FIRST_SAVED);
  });

  test("reconnecting the same address keeps the last check and its count", () => {
    saveWithPoll("first@example.test");

    const second = saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([9, 8]),
      labelFilter: LABEL,
      savedAt: SECOND_SAVED,
    });

    expect(second.last_polled_at).toBe(POLLED);
    expect(second.last_poll_new_messages).toBe(POLLED_COUNT);
  });

  test("reconnecting the same address in other letters keeps the last check", () => {
    saveWithPoll("first@example.test");

    const second = saveMailAccount(database, {
      address: "First@Example.test",
      refreshTokenEnc: new Uint8Array([9, 8]),
      labelFilter: LABEL,
      savedAt: SECOND_SAVED,
    });

    expect(second.last_polled_at).toBe(POLLED);
  });

  test("connecting another address clears the last check and its count", () => {
    saveWithPoll("first@example.test");

    const second = saveMailAccount(database, {
      address: "second@example.test",
      refreshTokenEnc: new Uint8Array([9, 8]),
      labelFilter: LABEL,
      savedAt: SECOND_SAVED,
    });

    expect(second.last_polled_at).toBeNull();
    expect(second.last_poll_new_messages).toBeNull();
    expect(findMailAccount(database)).toMatchObject({
      address: "second@example.test",
      last_polled_at: null,
      last_poll_new_messages: null,
    });
  });

  test("returns the blob as a Uint8Array", () => {
    saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([4, 5]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    });

    expect(findMailAccount(database)?.refresh_token_enc).toBeInstanceOf(
      Uint8Array,
    );
  });

  test("the table refuses a status other than ok or reauth_needed", () => {
    saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([1]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    });

    expect(() =>
      database.prepare("UPDATE mail_account SET status = 'broken'").run(),
    ).toThrow();
  });

  test("the table refuses a second row", () => {
    saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([1]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    });

    expect(() =>
      database
        .prepare(
          `INSERT INTO mail_account
             (id, provider, address, label_filter, refresh_token_enc, status,
              status_changed_at, created_at)
           VALUES (2, 'gmail', 'other@example.test', ?, x'01', 'ok', ?, ?)`,
        )
        .run(LABEL, FIRST_SAVED, FIRST_SAVED),
    ).toThrow();
  });
});

describe("recordMailPoll and setMailAccountStatus", () => {
  function connected(): number {
    return saveMailAccount(database, {
      address: "first@example.test",
      refreshTokenEnc: new Uint8Array([1]),
      labelFilter: LABEL,
      savedAt: FIRST_SAVED,
    }).id;
  }

  test("recordMailPoll sets last_polled_at and last_poll_new_messages and nothing else", () => {
    const id = connected();
    const before = findMailAccount(database);

    recordMailPoll(database, id, POLLED, 2);

    expect(findMailAccount(database)).toEqual({
      ...before,
      last_polled_at: POLLED,
      last_poll_new_messages: 2,
    });
  });

  test("setMailAccountStatus sets the status and its time, and leaves last_polled_at", () => {
    const id = connected();
    recordMailPoll(database, id, POLLED, 0);

    setMailAccountStatus(database, id, "reauth_needed", SECOND_SAVED);

    expect(findMailAccount(database)).toMatchObject({
      status: "reauth_needed",
      status_changed_at: SECOND_SAVED,
      last_polled_at: POLLED,
    });
  });
});
