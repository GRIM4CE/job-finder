import { type Database, runInTransaction } from "../database-connection.ts";

export type MailAccountStatus = "ok" | "reauth_needed";

export type MailAccountRow = {
  readonly id: number;
  readonly provider: string;
  readonly address: string;
  readonly label_filter: string;
  readonly refresh_token_enc: Uint8Array;
  readonly status: MailAccountStatus;
  readonly status_changed_at: string;
  readonly last_polled_at: string | null;
  readonly last_poll_new_messages: number | null;
  readonly created_at: string;
};

export type NewMailAccount = {
  readonly address: string;
  readonly refreshTokenEnc: Uint8Array;
  readonly labelFilter: string;
  readonly savedAt: string;
};

const GMAIL_PROVIDER = "gmail";

export function findMailAccount(
  database: Database,
): MailAccountRow | undefined {
  return database
    .prepare("SELECT * FROM mail_account ORDER BY id LIMIT 1")
    .get() as MailAccountRow | undefined;
}

function insertMailAccount(
  database: Database,
  account: NewMailAccount,
): MailAccountRow {
  return database
    .prepare(
      `INSERT INTO mail_account
         (id, provider, address, label_filter, refresh_token_enc, status,
          status_changed_at, created_at)
       VALUES (1, ?, ?, ?, ?, 'ok', ?, ?)
       RETURNING *`,
    )
    .get(
      GMAIL_PROVIDER,
      account.address,
      account.labelFilter,
      account.refreshTokenEnc,
      account.savedAt,
      account.savedAt,
    ) as MailAccountRow;
}

function replaceMailAccount(
  database: Database,
  mailAccountId: number,
  account: NewMailAccount,
): MailAccountRow {
  return database
    .prepare(
      `UPDATE mail_account
          SET last_polled_at = CASE WHEN lower(address) = lower(?1)
                                    THEN last_polled_at END,
              last_poll_new_messages = CASE WHEN lower(address) = lower(?1)
                                            THEN last_poll_new_messages END,
              address = ?1, label_filter = ?2, refresh_token_enc = ?3,
              status = 'ok', status_changed_at = ?4
        WHERE id = ?5
        RETURNING *`,
    )
    .get(
      account.address,
      account.labelFilter,
      account.refreshTokenEnc,
      account.savedAt,
      mailAccountId,
    ) as MailAccountRow;
}

// Another address is another mailbox, so the record of the last check is
// cleared and the first check looks back over the whole first-check window. The
// same address, ignoring case, keeps it.
export function saveMailAccount(
  database: Database,
  account: NewMailAccount,
): MailAccountRow {
  return runInTransaction(database, () => {
    const existing = findMailAccount(database);
    return existing === undefined
      ? insertMailAccount(database, account)
      : replaceMailAccount(database, existing.id, account);
  });
}

export function recordMailPoll(
  database: Database,
  mailAccountId: number,
  polledAt: string,
  newMessageCount: number,
): void {
  database
    .prepare(
      `UPDATE mail_account
          SET last_polled_at = ?, last_poll_new_messages = ?
        WHERE id = ?`,
    )
    .run(polledAt, newMessageCount, mailAccountId);
}

export function setMailAccountStatus(
  database: Database,
  mailAccountId: number,
  status: MailAccountStatus,
  changedAt: string,
): void {
  database
    .prepare(
      "UPDATE mail_account SET status = ?, status_changed_at = ? WHERE id = ?",
    )
    .run(status, changedAt, mailAccountId);
}
