import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { requireSignedInSession } from "../../../request/signed-in-session";
import styles from "./session-section.module.scss";
import { signOut } from "./sign-out-action";

export async function SessionSection() {
  const session = await requireSignedInSession();
  return (
    <SectionCard heading="Session">
      <Text as="p" variant="small-body" className={styles.text}>
        Signed in on this device until{" "}
        {shortDateText(session.expires_at, serverTimeZone())}, extended on each
        visit.
      </Text>
      <form action={signOut}>
        <Button variant="text" type="submit" className={styles.signOut}>
          Sign out
        </Button>
      </form>
    </SectionCard>
  );
}
