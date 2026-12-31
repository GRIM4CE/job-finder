import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { QualityScreen } from "../../../../products/analytics/quality-parts/quality-screen";
import { MailCheckLine } from "../../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../../products/jobs/views/section-links";
import { SignedInFrame } from "../../../../layout/signed-in-frame";
import type { SearchParameters } from "../../../../request/search-parameters";
import { requireSignedInSession } from "../../../../request/signed-in-session";

export default async function ApplicationQualityPage({
  searchParams,
}: {
  searchParams: Promise<SearchParameters>;
}) {
  await requireSignedInSession();
  const { part, skill, archived } = await searchParams;
  return (
    <SignedInFrame
      sidebarLine={<MailCheckLine />}
      pageName="Analytics"
      sectionLinks={
        <SectionLinks
          counts={countJobsByView(getSharedDatabase(process.env), new Date())}
        />
      }
    >
      <PageArea>
        <QualityScreen
          partParameter={part}
          skillParameter={skill}
          archivedParameter={archived}
        />
      </PageArea>
    </SignedInFrame>
  );
}
