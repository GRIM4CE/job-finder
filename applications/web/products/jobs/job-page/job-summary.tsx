import type { JobDetails } from "@job-finder/database/job-details-queries";
import type { SummarySections } from "@job-finder/database/score-queries";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import styles from "./job-page.module.scss";
import { PostingInstructions } from "./posting-instructions";

const UNREAD_TEXT =
  "This listing could not be read, so there is no summary, score or description. Open the posting link to read it.";
const NO_SUMMARY_TEXT = "There is no summary for this job.";
const NOT_STATED_TEXT = "Not stated";

const SECTIONS: readonly {
  readonly key: keyof SummarySections;
  readonly heading: string;
}[] = [
  { key: "theJob", heading: "The job" },
  { key: "payAndBenefits", heading: "Pay and benefits" },
];

function SectionItems({ items }: { readonly items: readonly string[] }) {
  if (items.length === 0) {
    return (
      <Text as="p" variant="muted" className={styles.summaryText}>
        {NOT_STATED_TEXT}
      </Text>
    );
  }
  if (items.length === 1) {
    return (
      <Text as="p" variant="body" className={styles.summaryText}>
        {items[0]}
      </Text>
    );
  }
  return (
    <ul className={styles.summaryList}>
      {items.map((item, index) => (
        <li key={`${String(index)}-${item}`}>
          <Text as="span" variant="body">
            {item}
          </Text>
        </li>
      ))}
    </ul>
  );
}

// The items are model output from untrusted posting text (record 0004): text
// only, never markup.
function ScoreSections({ sections }: { readonly sections: SummarySections }) {
  return (
    <>
      {SECTIONS.map(({ key, heading }) => (
        <div key={key} className={styles.summarySection}>
          <Text as="h2" variant="item-title" className={styles.summaryHeading}>
            {heading}
          </Text>
          <SectionItems items={sections[key]} />
        </div>
      ))}
    </>
  );
}

function emptyText(isRead: boolean): string {
  return isRead ? NO_SUMMARY_TEXT : UNREAD_TEXT;
}

// A job scored before the sections existed, or whose stored sections cannot be
// read, keeps its one-line summary. A job whose listing was never read has no
// tabs, so its Summary card says why.
export function SummaryCard({
  job,
  isRead,
  instructions,
}: {
  readonly job: Pick<JobDetails, "summary" | "summary_sections">;
  readonly isRead: boolean;
  // As the read in use stores them.
  readonly instructions: string | null | undefined;
}) {
  const summary = job.summary?.trim() ?? "";
  const hasSummary = isRead && summary !== "";
  const sections = isRead ? job.summary_sections : undefined;
  return (
    <Card className={styles.card} aria-label="Summary">
      <PostingInstructions instructions={instructions} />
      {sections === undefined ? (
        <Text
          as="p"
          variant={hasSummary ? "body" : "muted"}
          className={styles.cardText}
        >
          {hasSummary ? summary : emptyText(isRead)}
        </Text>
      ) : (
        <ScoreSections sections={sections} />
      )}
    </Card>
  );
}
