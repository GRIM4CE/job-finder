import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { WeeklyGoalSection } from "../../../products/analytics/goal-settings/weekly-goal-section";
import { PostingReaderSection } from "../../../products/analytics/reader-settings/posting-reader-section";
import { AddDeviceSection } from "../../../products/sign-in/add-device-settings/add-device-section";
import { PasskeysSection } from "../../../products/sign-in/passkeys-settings/passkeys-section";
import { SessionSection } from "../../../products/sign-in/session-settings/session-section";
import { SectionLinks } from "../../../products/jobs/views/section-links";
import { MailCheckLine } from "../../../products/gmail-connection/mail-status/mail-check-line";
import { MailSection } from "../../../products/gmail-connection/gmail-settings/mail-section";
import { DismissedRolesSection } from "../../../products/profile/dismissed-roles/dismissed-roles-section";
import { ModelSpendSection } from "../../../products/model-spending/spend-settings/model-spend-section";
import type { SearchParameters } from "../../../request/search-parameters";
import { SignedInFrame } from "../../../layout/signed-in-frame";
import { requireSignedInSession } from "../../../request/signed-in-session";

const FAILED_VALUE = "failed";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParameters>;
}) {
  await requireSignedInSession();
  const { gmail } = await searchParams;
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
        <MailSection hasConnectionFailed={gmail === FAILED_VALUE} />
        <ModelSpendSection />
        <PostingReaderSection />
        <WeeklyGoalSection />
        <DismissedRolesSection />
        <PasskeysSection />
        <AddDeviceSection />
        <SessionSection />
      </PageArea>
    </SignedInFrame>
  );
}
