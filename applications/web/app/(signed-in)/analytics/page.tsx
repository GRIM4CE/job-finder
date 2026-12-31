import { getSharedDatabase } from "@job-finder/database/database-connection";
import { listApplicationHistories } from "@job-finder/database/application-history-queries";
import { countJobsByView } from "@job-finder/database/saved-job-queries";
import { readWeeklyGoal } from "@job-finder/database/weekly-goal-queries";
import { PageArea } from "@job-finder/design-system/page-area";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { OutcomesCard } from "../../../products/analytics/outcomes/outcomes-card";
import { readAnalyticsRange } from "../../../products/analytics/range/analytics-range";
import { ThisWeekCard } from "../../../products/analytics/this-week/this-week-card";
import { WeeklyGraphSection } from "../../../products/analytics/weekly-graph/weekly-graph-section";
import { MailCheckLine } from "../../../products/gmail-connection/mail-status/mail-check-line";
import { SectionLinks } from "../../../products/jobs/views/section-links";
import { SignedInFrame } from "../../../layout/signed-in-frame";
import { requireSignedInSession } from "../../../request/signed-in-session";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { range: rangeParameter } = await searchParams;
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const now = new Date();
  const timeZone = serverTimeZone();
  const range = readAnalyticsRange(rangeParameter);
  const histories = listApplicationHistories(database);
  const goal = readWeeklyGoal(database);
  return (
    <SignedInFrame
      sidebarLine={<MailCheckLine />}
      pageName="Analytics"
      sectionLinks={<SectionLinks counts={countJobsByView(database, now)} />}
    >
      <PageArea>
        <ThisWeekCard
          histories={histories}
          goal={goal}
          now={now}
          timeZone={timeZone}
        />
        <WeeklyGraphSection
          range={range}
          histories={histories}
          goal={goal}
          now={now}
          timeZone={timeZone}
        />
        <OutcomesCard {...{ range, histories, now, timeZone }} />
      </PageArea>
    </SignedInFrame>
  );
}
