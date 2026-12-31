import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  findPostingReader,
  POSTING_READERS,
} from "@job-finder/database/posting-reader-queries";
import { Button } from "@job-finder/design-system/button";
import { SectionCard } from "@job-finder/design-system/section-card";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { READER_NAMES } from "../reading-quality/reading-quality-words";
import { savePostingReader } from "./save-posting-reader-action";
import styles from "./posting-reader-section.module.scss";

export async function PostingReaderSection() {
  await requireSignedInSession();
  const { reader } = findPostingReader(getSharedDatabase(process.env));
  return (
    <SectionCard heading="Posting reader">
      <form action={savePostingReader} className={styles.readers}>
        {POSTING_READERS.map((choice) => (
          <Button
            key={choice}
            variant="chip"
            type="submit"
            name="reader"
            value={choice}
            aria-pressed={choice === reader}
          >
            {READER_NAMES[choice]}
          </Button>
        ))}
      </form>
    </SectionCard>
  );
}
