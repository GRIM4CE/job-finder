import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { findOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { picksOf } from "@job-finder/database/profile-picks";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import {
  hasOpenRoleSuggestionTask,
  listDismissedRoles,
  listSuggestedRoles,
} from "@job-finder/database/suggested-role-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { SignedInFrame } from "../../../layout/signed-in-frame";
import { MailCheckLine } from "../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../products/jobs/views/section-links";
import { ProfileForm } from "../../../products/profile/profile-form/profile-form";
import type { RoleFacts } from "../../../products/profile/suggested-roles/role-choices";
import { requireSignedInSession } from "../../../request/signed-in-session";

// Only what the card shows is sent to the browser.
function roleFactsOf(
  database: Database,
  version: ProfileVersionRow | undefined,
): RoleFacts {
  const bank = getNewestBankVersion(database);
  const suggested =
    bank === undefined ? [] : listSuggestedRoles(database, bank.id);
  return {
    hasBank: bank !== undefined,
    hasPicks: version !== undefined && picksOf(version) !== undefined,
    suggested: suggested.map(({ name, why }) => ({ name, why })),
    dismissed: listDismissedRoles(database).map(({ name }) => name),
    isTaskOpen: hasOpenRoleSuggestionTask(database),
  };
}

export default async function ProfilePage() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const version = findLatestProfileVersion(database);
  return (
    <SignedInFrame
      sidebarLine={<MailCheckLine />}
      pageName="Profile"
      sectionLinks={
        <SectionLinks counts={countJobsByView(database, new Date())} />
      }
    >
      <PageArea>
        <ProfileForm
          version={version}
          phone={findOwnerPhone(database)}
          roleFacts={roleFactsOf(database, version)}
        />
      </PageArea>
    </SignedInFrame>
  );
}
