import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countEmailMessagesNotRead } from "@job-finder/database/email-message-queries";
import {
  findMailAccount,
  type MailAccountRow,
} from "@job-finder/database/mail-account-queries";
import { chooseGmailClient } from "@job-finder/gmail-client/choose-gmail-client";
import {
  ALERT_LABEL,
  MAIL_POLL_INTERVAL_MINUTES,
} from "@job-finder/gmail-client/gmail-client";
import {
  elapsedTimeText,
  serverTimeZone,
  weekdayAndClockText,
} from "@job-finder/utilities/time-formatting";
import { connectGmail } from "../connect/connect-gmail-action";
import { type FailedCheck, failedCheckOf } from "../mail-status/failed-check";
import {
  lastCheckName,
  lastCheckText,
  noCheckText,
  notReadText,
} from "./mail-words";
import { requireSignedInSession } from "../../../request/signed-in-session";
import styles from "./mail-section.module.scss";

function TextRow({
  name,
  value,
  isStacked,
}: {
  name: string;
  value: string;
  isStacked?: boolean;
}) {
  return (
    <ValueRow name={name} isStacked={isStacked}>
      <Text as="span" variant="small-body">
        {value}
      </Text>
    </ValueRow>
  );
}

function LastCheckRow({
  account,
  isFailureShown,
}: {
  account: MailAccountRow;
  isFailureShown: boolean;
}) {
  return (
    <TextRow
      name={lastCheckName(isFailureShown)}
      value={
        account.last_polled_at === null
          ? noCheckText(isFailureShown)
          : lastCheckText(
              elapsedTimeText(
                account.last_polled_at,
                new Date(),
                serverTimeZone(),
              ),
              account.last_poll_new_messages,
            )
      }
    />
  );
}

function FailedCheckRows({ failedCheck }: { failedCheck: FailedCheck }) {
  return (
    <>
      <ValueRow name="Check failed">
        <Text as="span" variant="error">
          {elapsedTimeText(
            failedCheck.finishedAt,
            new Date(),
            serverTimeZone(),
          )}
        </Text>
      </ValueRow>
      <TextRow name="Reason" value={failedCheck.reason} isStacked />
    </>
  );
}

function ConnectedRows({
  account,
  notReadCount,
  failedCheck,
}: {
  account: MailAccountRow;
  notReadCount: number;
  failedCheck: FailedCheck | undefined;
}) {
  return (
    <ValueRows>
      <ValueRow name="Status">
        <Text as="span" variant="status-good">
          Connected, read-only
        </Text>
      </ValueRow>
      <TextRow name="Account" value={account.address} />
      <TextRow name="Label read" value={account.label_filter} />
      <LastCheckRow
        account={account}
        isFailureShown={failedCheck !== undefined}
      />
      {failedCheck === undefined ? undefined : (
        <FailedCheckRows failedCheck={failedCheck} />
      )}
      <TextRow
        name="Checks"
        value={`Every ${String(MAIL_POLL_INTERVAL_MINUTES)} min`}
      />
      {notReadCount >= 1 ? (
        <TextRow name="Not read" value={notReadText(notReadCount)} />
      ) : undefined}
    </ValueRows>
  );
}

function ReconnectCard({ account }: { account: MailAccountRow }) {
  const { day, clock } = weekdayAndClockText(
    account.status_changed_at,
    new Date(),
    serverTimeZone(),
  );
  return (
    <div className={styles.reconnectCard}>
      <Text as="p" variant="warning">
        <strong>Gmail needs to be reconnected</strong>
      </Text>
      <Text as="p" variant="warning" className={styles.reconnectText}>
        Google stopped accepting the saved access on {day} at {clock}. Job
        Finder does not retry on its own, so no alerts have been read since
        then. Nothing already read was lost.
      </Text>
      <form action={connectGmail}>
        <Button variant="primary" type="submit" className={styles.button}>
          Reconnect Gmail
        </Button>
      </form>
    </div>
  );
}

function FailureNotice() {
  return (
    <Text as="p" variant="error" className={styles.failure}>
      Gmail was not connected. Try again.
    </Text>
  );
}

function ConnectGmail() {
  return (
    <>
      <Text as="p" variant="small-body" className={styles.text}>
        Connect the Gmail account your job alerts arrive in. Job Finder asks
        Google for read-only access: it can read mail under one label and cannot
        send, change or delete anything.
      </Text>
      <form action={connectGmail}>
        <Button variant="primary" type="submit" className={styles.button}>
          Connect Gmail
        </Button>
      </form>
      <Text as="p" variant="hint" className={styles.hint}>
        Job Finder reads the label named &quot;{ALERT_LABEL}&quot;. Create that
        label in Gmail and add a filter that puts your alert emails under it.
      </Text>
    </>
  );
}

function AccountBody({
  account,
  notReadCount,
  failedCheck,
}: {
  account: MailAccountRow | undefined;
  notReadCount: number;
  failedCheck: FailedCheck | undefined;
}) {
  if (account === undefined) {
    return <ConnectGmail />;
  }
  return account.status === "reauth_needed" ? (
    <ReconnectCard account={account} />
  ) : (
    <>
      <ConnectedRows
        account={account}
        notReadCount={notReadCount}
        failedCheck={failedCheck}
      />
      {failedCheck === undefined ? undefined : (
        <Text as="p" variant="hint" className={styles.hint}>
          Job Finder tries again by itself at the next check. You do not need to
          do anything.
        </Text>
      )}
    </>
  );
}

// The encrypted token never leaves the server: only the address, the label and
// the last error reach the page.
export async function MailSection({
  hasConnectionFailed,
}: {
  readonly hasConnectionFailed: boolean;
}) {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const account = findMailAccount(database);
  const isConnectionNeeded = account?.status !== "ok";
  return (
    <SectionCard heading="Gmail">
      {chooseGmailClient(process.env).isFake ? (
        <Text as="p" variant="hint" className={styles.testMode}>
          Test mode: using the fake Gmail client.
        </Text>
      ) : undefined}
      {hasConnectionFailed && isConnectionNeeded ? (
        <FailureNotice />
      ) : undefined}
      <AccountBody
        account={account}
        notReadCount={countEmailMessagesNotRead(database)}
        failedCheck={failedCheckOf(database, account)}
      />
    </SectionCard>
  );
}
