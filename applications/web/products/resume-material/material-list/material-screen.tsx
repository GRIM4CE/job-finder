import {
  type BankVersionRow,
  getNewestBankVersion,
} from "@job-finder/database/bank-version-queries";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { readStoredBank } from "@job-finder/portfolio-client/stored-bank";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { MaterialSearch } from "../material-search/material-search";
import { MaterialPartLinks } from "./material-part-links";
import {
  contentOfPart,
  listMaterialParts,
  readMaterialPart,
} from "./material-parts";
import styles from "./material-screen.module.scss";

type PartParameter = string | string[] | undefined;

function NothingPulled() {
  return (
    <>
      <Text as="p" variant="muted" className={styles.line}>
        Nothing pulled yet.
      </Text>
      <Link
        as={RouteLink}
        variant="navigation"
        className={styles.bankPull}
        href="/settings/bank-pull"
      >
        Bank pull
      </Link>
    </>
  );
}

function Material({
  version,
  partParameter,
}: {
  readonly version: BankVersionRow;
  readonly partParameter: PartParameter;
}) {
  const bank = readStoredBank(version);
  const parts = listMaterialParts(bank);
  const picked = readMaterialPart(parts, partParameter);
  const pulledDate = shortDateText(version.pulled_at, serverTimeZone());
  return (
    <>
      <Text as="p" variant="small-muted" className={styles.line}>
        Version {version.file_version}, pulled {pulledDate}.
      </Text>
      <MaterialSearch partId={picked.id} content={contentOfPart(bank, picked)}>
        <MaterialPartLinks parts={parts} pickedId={picked.id} />
      </MaterialSearch>
    </>
  );
}

export async function MaterialScreen({
  partParameter,
}: {
  readonly partParameter: PartParameter;
}) {
  await requireSignedInSession();
  const newest = getNewestBankVersion(getSharedDatabase(process.env));
  return newest === undefined ? (
    <NothingPulled />
  ) : (
    <Material version={newest} partParameter={partParameter} />
  );
}
