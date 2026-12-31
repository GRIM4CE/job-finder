import { getSharedDatabase } from "@job-finder/database/database-connection";
import { findOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { findLatestProfileVersion } from "@job-finder/database/profile-version-queries";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { SignedInFrame } from "../../../layout/signed-in-frame";
import { MailCheckLine } from "../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../products/jobs/views/section-links";
import { ProfileForm } from "../../../products/profile/profile-form/profile-form";
import { requireSignedInSession } from "../../../request/signed-in-session";

export default async function ProfilePage() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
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
          version={findLatestProfileVersion(database)}
          phone={findOwnerPhone(database)}
        />
      </PageArea>
    </SignedInFrame>
  );
}
