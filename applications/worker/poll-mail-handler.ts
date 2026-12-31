import { recordParsedPostings } from "@job-finder/gmail-client/record-parsed-postings";
import {
  type Database,
  runInTransaction,
} from "@job-finder/database/database-connection";
import {
  hasEmailMessage,
  insertEmailMessage,
} from "@job-finder/database/email-message-queries";
import {
  findMailAccount,
  type MailAccountRow,
  recordMailPoll,
  setMailAccountStatus,
} from "@job-finder/database/mail-account-queries";
import { AccessRevokedError } from "@job-finder/gmail-client/gmail-client";
import type { GmailClient } from "@job-finder/gmail-client/gmail-client";
import {
  decryptToken,
  TokenDecryptionError,
} from "@job-finder/gmail-client/token-encryption";
import { errorMessage } from "@job-finder/utilities/error-message";
import { daysBefore } from "@job-finder/utilities/moments";
import { readMessage } from "./read-message.ts";

type PollMailDependencies = {
  readonly client: GmailClient;
  readonly tokenKey: Uint8Array;
};

type Account = { readonly id: number; readonly refreshToken: string };

// A message that arrives while a check runs, or whose label is applied late,
// can be dated just before the check. Stored messages are skipped, so the
// overlap is safe.
const LISTING_MARGIN_DAYS = 1;

// The client looks back only two days by itself, so a longer gap (the machine
// off, or the account waiting to be reconnected) would lose mail.
function listingStart(lastPolledAt: string | null): Date | undefined {
  return lastPolledAt === null
    ? undefined
    : daysBefore(new Date(lastPolledAt), LISTING_MARGIN_DAYS);
}

// Every await comes before the transaction, which is synchronous.
async function storeMessage(
  database: Database,
  client: GmailClient,
  account: Account,
  messageId: string,
  now: Date,
): Promise<void> {
  const { raw, receivedAt } = await client.getMessage(
    account.refreshToken,
    messageId,
  );
  const reading = await readMessage(raw);
  runInTransaction(database, () => {
    const stored = insertEmailMessage(database, {
      mailAccountId: account.id,
      providerMessageId: messageId,
      receivedAt,
      fromAddress: reading.fromAddress,
      subject: reading.subject,
      raw,
      parseStatus: reading.parseStatus,
      parser: reading.parser,
      parseError: reading.parseError,
      createdAt: now.toISOString(),
    });
    if (reading.parseStatus === "parsed") {
      recordParsedPostings(
        database,
        {
          emailMessageId: stored.id,
          parserName: reading.parser,
          receivedAt,
          postings: reading.postings,
        },
        now,
      );
    }
  });
}

// A message that fails does not stop the rest: the check throws once at the
// end, so the task retries. A refusal of the token ends it at once.
async function storeNewMessages(
  database: Database,
  client: GmailClient,
  found: MailAccountRow,
  account: Account,
  now: Date,
): Promise<number> {
  const messageIds = await client.listMessageIds(
    account.refreshToken,
    found.label_filter,
    listingStart(found.last_polled_at),
  );
  const newIds = messageIds.filter((id) => !hasEmailMessage(database, id));
  let storedCount = 0;
  let failedCount = 0;
  let firstFailure = "";
  for (const messageId of newIds) {
    try {
      await storeMessage(database, client, account, messageId, now);
      storedCount += 1;
    } catch (error) {
      if (error instanceof AccessRevokedError) {
        throw error;
      }
      firstFailure = failedCount === 0 ? errorMessage(error) : firstFailure;
      failedCount += 1;
    }
  }
  if (failedCount > 0) {
    throw new Error(
      `${String(failedCount)} of ${String(newIds.length)} new messages could not be fetched or stored. The first error: ${firstFailure}`,
    );
  }
  return storedCount;
}

// A refused token, or one that cannot be decrypted because the key changed,
// marks the account reauth_needed and succeeds: retrying cannot help (record
// 0004). Any other error is thrown, so the task retries.
export function createPollMail({ client, tokenKey }: PollMailDependencies) {
  return async function pollMail(database: Database, now: Date): Promise<void> {
    const found = findMailAccount(database);
    if (found === undefined || found.status === "reauth_needed") {
      return;
    }
    let storedCount: number;
    try {
      const account = {
        id: found.id,
        refreshToken: decryptToken(found.refresh_token_enc, tokenKey),
      };
      storedCount = await storeNewMessages(
        database,
        client,
        found,
        account,
        now,
      );
    } catch (error) {
      if (!(
        error instanceof AccessRevokedError ||
        error instanceof TokenDecryptionError
      )) {
        throw error;
      }
      setMailAccountStatus(
        database,
        found.id,
        "reauth_needed",
        now.toISOString(),
      );
      return;
    }
    recordMailPoll(database, found.id, now.toISOString(), storedCount);
  };
}
