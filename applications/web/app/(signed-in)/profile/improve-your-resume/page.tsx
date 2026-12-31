import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import { ImproveResumeScreen } from "../../../../products/jobs/improve-resume/improve-resume-screen";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { SignedInFrame } from "../../../../layout/signed-in-frame";
import { requireSignedInSession } from "../../../../request/signed-in-session";

export default async function ImproveYourResumePage() {
  await requireSignedInSession();
  return (
    <SignedInFrame
      sidebarLine={<MailCheckLine />}
      pageName="Profile"
      sectionLinks={
        <SectionLinks
          counts={countJobsByView(getSharedDatabase(process.env), new Date())}
        />
      }
    >
      <PageArea>
        <ImproveResumeScreen />
      </PageArea>
    </SignedInFrame>
  );
}
