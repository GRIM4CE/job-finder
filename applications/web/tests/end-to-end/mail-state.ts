import {
  recordMailPoll,
  saveMailAccount,
  setMailAccountStatus,
} from "@job-finder/database/mail-account-queries";
import { scheduleTask } from "@job-finder/database/task-queries";
import {
  FAKE_GMAIL_ADDRESS,
  FAKE_REFRESH_TOKEN,
} from "@job-finder/gmail-client/fake-gmail-client";
import {
  ALERT_LABEL,
  MAIL_POLL_INTERVAL_MINUTES,
  POLL_MAIL_TASK_KIND,
} from "@job-finder/gmail-client/gmail-client";
import { encryptToken } from "@job-finder/gmail-client/token-encryption";
import {
  FAILED_CHECK_ATTEMPTS,
  MILLISECONDS_PER_MINUTE,
  withDatabase,
} from "./database-state.ts";
import { failTaskForGood } from "./failed-tasks.ts";
import { TEST_TOKEN_ENC_KEY } from "./test-server.ts";

type ConnectedGmailOptions = {
  readonly lastPolledAt?: string;
  readonly status?: "reauth_needed";
};

// Stores what the Connect Gmail callback stores, so the worker can read it.
export function seedConnectedGmail(options: ConnectedGmailOptions = {}): void {
  const now = new Date().toISOString();
  withDatabase((database) => {
    const account = saveMailAccount(database, {
      address: FAKE_GMAIL_ADDRESS,
      refreshTokenEnc: encryptToken(
        FAKE_REFRESH_TOKEN,
        Buffer.from(TEST_TOKEN_ENC_KEY, "base64"),
      ),
      labelFilter: ALERT_LABEL,
      savedAt: now,
    });
    if (options.lastPolledAt !== undefined) {
      recordMailPoll(database, account.id, options.lastPolledAt, 0);
    }
    if (options.status !== undefined) {
      setMailAccountStatus(database, account.id, options.status, now);
    }
  });
}

export function failMailCheck(
  errorText: string,
  failedMinutesAgo: number,
): void {
  const firstAttemptAt =
    Date.now() -
    (failedMinutesAgo + FAILED_CHECK_ATTEMPTS - 1) * MILLISECONDS_PER_MINUTE;
  withDatabase((database) => {
    scheduleTask(
      database,
      POLL_MAIL_TASK_KIND,
      MAIL_POLL_INTERVAL_MINUTES,
      new Date(firstAttemptAt),
    );
    failTaskForGood(
      database,
      POLL_MAIL_TASK_KIND,
      errorText,
      new Date(firstAttemptAt),
    );
  });
}
