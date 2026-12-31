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
import {
  type ReadingQualityText,
  readingQualityText,
} from "./reading-quality-words";
import styles from "./reading-quality-card.module.scss";

function Judgment({ text }: { readonly text: ReadingQualityText }) {
  return (
    <div className={styles.judgment}>
      {text.verdicts.map((verdict) => (
        <Text
          key={verdict}
          as="p"
          variant={text.isWarning ? "status-bad" : "strong-small-body"}
          className={styles.line}
        >
          {verdict}
        </Text>
      ))}
      <Text as="p" variant="small-body" className={styles.line}>
        {text.detail}
      </Text>
    </div>
  );
}

// The reader in use and what is counted of it (record 0139).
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
      <Judgment text={text} />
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
