import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import {
  countMonthCalls,
  sumMonthSpend,
} from "@job-finder/database/model-call-queries";
import { ProgressBar } from "@job-finder/design-system/progress-bar";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { readDailyCapDollars } from "@job-finder/anthropic-client/anthropic-settings";
import { allowanceSoFar } from "@job-finder/anthropic-client/rolling-budget";
import { requireSignedInSession } from "../../../request/signed-in-session";
import {
  dailyLineText,
  dollarsText,
  meterRange,
  meterValueText,
} from "./model-spend-words";
import styles from "./model-spend-section.module.scss";

const COUNTED_CALLS = [
  ["Job pages read by Claude", "listing_reading"],
  ["Locations checked", "location_check"],
  ["Agencies checked", "agency_check"],
  ["Postings scored", "scoring"],
] as const;

function AmountLine({
  spend,
  allowance,
}: {
  readonly spend: number;
  readonly allowance: number;
}) {
  return (
    <Text as="p" variant="muted" className={styles.amounts}>
      <Text as="span" variant="heading">
        {dollarsText(spend)}
      </Text>
      {` of ${dollarsText(allowance)} so far this month`}
    </Text>
  );
}

// The section that renders this has already checked the session.
function CallCounts({
  database,
  now,
}: {
  readonly database: Database;
  readonly now: Date;
}) {
  return (
    <ValueRows className={styles.counts}>
      {COUNTED_CALLS.map(([name, feature]) => (
        <ValueRow key={feature} name={name}>
          <Text as="span" variant="small-body">
            {String(countMonthCalls(database, now, feature))}
          </Text>
        </ValueRow>
      ))}
    </ValueRows>
  );
}

export async function ModelSpendSection() {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const now = new Date();
  const dailyCapDollars = readDailyCapDollars(process.env);
  const spend = sumMonthSpend(database, now);
  const allowance = allowanceSoFar(now, dailyCapDollars);
  const { value, max } = meterRange(spend, allowance);
  return (
    <SectionCard heading="Model spend">
      <AmountLine spend={spend} allowance={allowance} />
      <ProgressBar
        value={value}
        max={max}
        label="Model spend this month"
        valueText={meterValueText(spend, allowance)}
        className={styles.bar}
      />
      <Text as="p" variant="hint" className={styles.daily}>
        {dailyLineText(dailyCapDollars, now)}
      </Text>
      <CallCounts database={database} now={now} />
    </SectionCard>
  );
}
