import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { MaterialScreen } from "../../../../products/resume-material/material-list/material-screen";
import { SignedInFrame } from "../../../../layout/signed-in-frame";
import type { SearchParameters } from "../../../../request/search-parameters";
import { requireSignedInSession } from "../../../../request/signed-in-session";

export default async function ResumeMaterialPage({
  searchParams,
}: {
  searchParams: Promise<SearchParameters>;
}) {
  await requireSignedInSession();
  const { part } = await searchParams;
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
        <MaterialScreen partParameter={part} />
      </PageArea>
    </SignedInFrame>
  );
}
