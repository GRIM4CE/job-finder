import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findMailAccount } from "@job-finder/database/mail-account-queries";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import { requireSignedInSession } from "../../../request/signed-in-session";
import styles from "./reconnect-band.module.scss";

export async function ReconnectBand() {
  await requireSignedInSession();
  const account = findMailAccount(getSharedDatabase(process.env));
  if (account?.status !== "reauth_needed") {
    return undefined;
  }
  return (
    <section className={styles.band} aria-label="Gmail connection">
      <Text as="p" variant="warning">
        <strong>Gmail needs to be reconnected.</strong> No new alerts are being
        read.{" "}
        <Link as={RouteLink} variant="warning" href="/settings">
          Reconnect in Settings
        </Link>
      </Text>
    </section>
  );
}
