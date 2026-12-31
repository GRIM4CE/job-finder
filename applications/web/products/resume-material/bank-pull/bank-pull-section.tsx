import { getBankSource } from "@job-finder/database/bank-source-queries";
import {
  type BankVersionRow,
  getNewestBankVersion,
} from "@job-finder/database/bank-version-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { Link } from "@job-finder/design-system/link";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { countBullets } from "@job-finder/portfolio-client/resume-bank";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import {
  dateAndClockText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { AddressForm } from "./address-form";
import { PullForm } from "./pull-form";
import styles from "./bank-pull-section.module.scss";

function BulletsLink({ version }: { readonly version: BankVersionRow }) {
  return (
    <Link as={RouteLink} variant="navigation" href="/profile/resume-material">
      {countBullets(readStoredBank(version))}
    </Link>
  );
}

function PulledRows({ version }: { readonly version: BankVersionRow }) {
  const rows = [
    ["Version", version.file_version],
    ["Pulled", dateAndClockText(version.pulled_at, serverTimeZone())],
    ["Bullets", <BulletsLink key="bullets" version={version} />],
  ] as const;
  return (
    <ValueRows className={styles.rows}>
      {rows.map(([name, value]) => (
        <ValueRow key={name} name={name}>
          <Text as="span" variant="small-body">
            {value}
          </Text>
        </ValueRow>
      ))}
    </ValueRows>
  );
}

export async function BankPullSection() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const newest = getNewestBankVersion(database);
  return (
    <SectionCard heading="Bank pull" className={styles.section}>
      <AddressForm savedAddress={getBankSource(database)?.address ?? ""} />
      {newest === undefined ? (
        <Text as="p" variant="muted" className={styles.nothing}>
          Nothing pulled yet.
        </Text>
      ) : (
        <PulledRows version={newest} />
      )}
      <PullForm />
    </SectionCard>
  );
}
