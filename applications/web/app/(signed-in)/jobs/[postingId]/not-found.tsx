import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { JobNotFound } from "../../../../products/jobs/job-page/job-page";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import { SignedInFrame } from "../../../../layout/signed-in-frame";
import { requireSignedInSession } from "../../../../request/signed-in-session";

export default async function JobNotFoundRoute() {
  await requireSignedInSession();
  return (
    <SignedInFrame
      headerLine={<MailCheckLine />}
      sidebarLine={<MailCheckLine />}
      pageName="Jobs"
      sectionLinks={
        <SectionLinks
          counts={countJobsByView(getSharedDatabase(process.env), new Date())}
        />
      }
    >
      <JobNotFound />
    </SignedInFrame>
  );
}
