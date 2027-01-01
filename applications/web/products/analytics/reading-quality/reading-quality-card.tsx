import {
  type Database,
  getSharedDatabase,
} from "@job-finder/database/database-connection";
import { findPostingReader } from "@job-finder/database/posting-reader-queries";
import { readReadingQuality } from "@job-finder/database/reading-quality-queries";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { POSTING_READER_MODELS } from "@job-finder/posting-reading/read-posting";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { QualityJudgment } from "../quality-judgment/quality-judgment";
import { readingQualityText } from "./reading-quality-words";
import styles from "./reading-quality-card.module.scss";

// The reader in use and what is counted of it.
export function readQualityOfReaderInUse(database: Database) {
  const { reader, savedAt } = findPostingReader(database);
  const model = POSTING_READER_MODELS[reader];
  return {
    reader,
    quality: readReadingQuality(database, { model, since: savedAt }),
  };
}

export async function ReadingQualityCard() {
  await requireSignedInSession();
  const { reader, quality } = readQualityOfReaderInUse(
    getSharedDatabase(process.env),
  );
  const text = readingQualityText(reader, quality);
  return (
    <SectionCard heading="Reading postings">
      <QualityJudgment
        verdicts={text.verdicts}
        isWarning={text.isWarning}
        detail={text.detail}
      />
      <ValueRows className={styles.rows}>
        {text.rows.map(({ name, value }) => (
          <ValueRow key={name} name={name}>
            <Text as="span" variant="small-body">
              {value}
            </Text>
          </ValueRow>
        ))}
      </ValueRows>
    </SectionCard>
  );
}
