import { passkeyDatesText } from "@job-finder/sign-in/passkey-dates-text";
import { SectionCard } from "@job-finder/design-system/section-card";
import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listPasskeys } from "@job-finder/database/passkey-queries";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { PasskeyList } from "./passkey-list";

// Only what a row shows is sent to the browser.
export async function PasskeysSection() {
  const session = await requireSignedInSession();
  const now = new Date();
  const timeZone = serverTimeZone();
  const passkeys = listPasskeys(getSharedDatabase(process.env)).map((row) => ({
    id: row.id,
    name: row.name,
    datesText: passkeyDatesText(
      row.created_at,
      row.last_used_at,
      now,
      timeZone,
    ),
    isThisDevice: row.id === session.passkey_id,
  }));
  return (
    <SectionCard heading="Passkeys">
      <PasskeyList passkeys={passkeys} />
    </SectionCard>
  );
}
