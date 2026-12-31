import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findMailAccount } from "@job-finder/database/mail-account-queries";
import { Text } from "@job-finder/design-system/text";
import {
  elapsedTimeText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { requireSignedInSession } from "../../../request/signed-in-session";

// The account's status is left out on purpose: the reconnect band says what is
// wrong.
export async function MailCheckLine() {
  await requireSignedInSession();
  const account = findMailAccount(getSharedDatabase(process.env));
  if (account === undefined) {
    return undefined;
  }
  const text =
    account.last_polled_at === null
      ? "Mail not checked yet"
      : `Mail checked ${elapsedTimeText(account.last_polled_at, new Date(), serverTimeZone())}`;
  return (
    <Text as="p" variant="hint">
      {text}
    </Text>
  );
}
