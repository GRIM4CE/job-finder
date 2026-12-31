import type { ReviewArchive } from "@job-finder/database/review-archive-queries";
import { Button } from "@job-finder/design-system/button";
import { Link } from "@job-finder/design-system/link";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { RouteLink } from "../../../layout/route-link";
import { ClipboardTextButton } from "../clipboard-text-button/clipboard-text-button";
import { qualityPartAddress } from "../quality-parts/quality-parts";
import { restoreArchive } from "./restore-archive-action";
import { Entries } from "./resume-reviews-card";
import { archivedBatchWordsOf } from "./resume-reviews-text";
import styles from "./resume-reviews.module.scss";

// A narrow card breaks the heading before the date, never inside it.
const SPACE_INSIDE_A_DATE = / (?=\d+$)/;
const NO_BREAK_SPACE = "\u00a0";

function Batch({ archive }: { readonly archive: ReviewArchive }) {
  const words = archivedBatchWordsOf(archive, serverTimeZone());
  return (
    <SectionCard
      heading={words.heading.replace(SPACE_INSIDE_A_DATE, NO_BREAK_SPACE)}
      headingAside={
        <div className={styles.batchActions}>
          <form action={restoreArchive}>
            <input type="hidden" name="archiveId" value={archive.id} />
            <Button variant="small-text" type="submit">
              Restore
            </Button>
          </form>
          <ClipboardTextButton text={words.copyText} />
        </div>
      }
    >
      <Entries entries={words.entries} />
    </SectionCard>
  );
}

// The Archived page: a card for each batch, the newest first.
export function ArchivedBatches({
  archives,
}: {
  readonly archives: readonly ReviewArchive[];
}) {
  return (
    <div className={styles.archived}>
      <Text as="p" variant="hint" className={styles.back}>
        <Link
          as={RouteLink}
          variant="navigation"
          href={qualityPartAddress("resume-reviews")}
        >
          Back to resume reviews
        </Link>
      </Text>
      <div className={styles.batches}>
        {archives.map((archive) => (
          <Batch key={archive.id} archive={archive} />
        ))}
      </div>
    </div>
  );
}
