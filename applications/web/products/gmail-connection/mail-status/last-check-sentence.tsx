import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findMailAccount } from "@job-finder/database/mail-account-queries";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import {
  elapsedTimeText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { failedCheckOf } from "./failed-check";

export async function LastCheckSentence() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const account = findMailAccount(database);
  if (account === undefined) {
    return undefined;
  }
  if (failedCheckOf(database, account) !== undefined) {
    return (
      <Text as="p" variant="muted">
        The last mail check failed.{" "}
        <Link as={RouteLink} variant="navigation" href="/settings">
          See why in Settings
        </Link>
      </Text>
    );
  }
  return (
    <Text as="p" variant="muted">
      {account.last_polled_at === null
        ? "Mail has not been checked yet."
        : `Mail was last checked ${elapsedTimeText(account.last_polled_at, new Date(), serverTimeZone())}.`}
    </Text>
  );
}
