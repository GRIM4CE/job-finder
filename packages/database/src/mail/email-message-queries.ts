import type { Database } from "../database-connection.ts";

export type ParseStatus = "parsed" | "ignored" | "failed";

export type EmailMessageRow = {
  readonly id: number;
  readonly mail_account_id: number;
  readonly provider_message_id: string;
  readonly received_at: string;
  readonly from_address: string;
  readonly subject: string;
  readonly raw: Uint8Array;
  readonly parse_status: ParseStatus;
  readonly parser: string | null;
  readonly parse_error: string | null;
  readonly created_at: string;
};

export type NewEmailMessage = {
  readonly mailAccountId: number;
  readonly providerMessageId: string;
  readonly receivedAt: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly raw: Uint8Array;
  readonly parseStatus: ParseStatus;
  readonly parser: string | undefined;
  readonly parseError: string | undefined;
  readonly createdAt: string;
};

// Throws when the provider's id is already stored: the table's unique
// constraint refuses it.
export function insertEmailMessage(
  database: Database,
  message: NewEmailMessage,
): EmailMessageRow {
  return database
    .prepare(
      `INSERT INTO email_message
         (mail_account_id, provider_message_id, received_at, from_address,
          subject, raw, parse_status, parser, parse_error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      message.mailAccountId,
      message.providerMessageId,
      message.receivedAt,
      message.fromAddress,
      message.subject,
      message.raw,
      message.parseStatus,
      message.parser ?? null,
      message.parseError ?? null,
      message.createdAt,
    ) as EmailMessageRow;
}

export function hasEmailMessage(
  database: Database,
  providerMessageId: string,
): boolean {
  return (
    database
      .prepare("SELECT 1 FROM email_message WHERE provider_message_id = ?")
      .get(providerMessageId) !== undefined
  );
}

// Counts the messages with no parser for their sender and the ones whose parser
// failed.
export function countEmailMessagesNotRead(database: Database): number {
  const row = database
    .prepare(
      `SELECT count(*) AS message_count FROM email_message
        WHERE parse_status IN ('ignored', 'failed')`,
    )
    .get() as { message_count: number };
  return row.message_count;
}
