import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { TechnologyPairsSection } from "../../../../products/resume-material/technology-rules/technology-pairs-section";
import { SignedInFrame } from "../../../../layout/signed-in-frame";
import { requireSignedInSession } from "../../../../request/signed-in-session";

export default async function TechnologyPairsPage() {
  await requireSignedInSession();
  return (
    <SignedInFrame
      sidebarLine={<MailCheckLine />}
      pageName="Settings"
      sectionLinks={
        <SectionLinks
          counts={countJobsByView(getSharedDatabase(process.env), new Date())}
        />
      }
    >
      <PageArea>
        <TechnologyPairsSection />
      </PageArea>
    </SignedInFrame>
  );
}
