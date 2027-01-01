import { getSharedDatabase } from "@job-finder/database/database-connection";
import { countJobPageReadsByWeek } from "@job-finder/database/job-page-read-counts";
import { NumberTable } from "@job-finder/design-system/number-table";
import { SectionCard } from "@job-finder/design-system/section-card";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { QualityJudgment } from "../quality-judgment/quality-judgment";
import { jobPageReadsText } from "./job-page-reads-words";
import styles from "./job-page-reads-card.module.scss";

export async function JobPageReadsCard() {
  await requireSignedInSession();
  const counts = countJobPageReadsByWeek(
    getSharedDatabase(process.env),
    new Date(),
    serverTimeZone(),
  );
  const text = jobPageReadsText(counts);
  return (
    <SectionCard heading="Job pages">
      <QualityJudgment
        verdicts={[text.firstLine]}
        isWarning={text.isWarning}
        detail={text.secondLine}
      />
      {text.tables.map((table) => (
        <NumberTable
          key={table.name}
          name={table.name}
          columns={table.columns}
          rows={table.rows}
          className={styles.table}
        />
      ))}
    </SectionCard>
  );
}
