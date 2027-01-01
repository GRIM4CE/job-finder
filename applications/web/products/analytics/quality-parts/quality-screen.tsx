import { getSharedDatabase } from "@job-finder/database/database-connection";
import {
  type FeedbackEntry,
  listResumeFeedback,
} from "@job-finder/database/resume-feedback-queries";
import {
  listReviewArchives,
  type ReviewArchive,
} from "@job-finder/database/review-archive-queries";
import { listSuggestedSkillNames } from "@job-finder/database/suggested-skill-name-queries";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import { PartColumns } from "../../../layout/part-links/part-links";
import { requireSignedInSession } from "../../../request/signed-in-session";
import { JobPageReadsCard } from "../job-page-reads/job-page-reads-card";
import {
  ReadingQualityCard,
  readQualityOfReaderInUse,
} from "../reading-quality/reading-quality-card";
import { foundShareText } from "../reading-quality/reading-quality-words";
import { ArchivedBatches } from "../resume-reviews/archived-batches";
import { ResumeReviewsCard } from "../resume-reviews/resume-reviews-card";
import { SkillNameDetails } from "../skill-names/skill-name-details";
import { SkillNamesCard } from "../skill-names/skill-names-card";
import {
  findSkillName,
  type ShownSkillName,
  shownSkillNamesOf,
} from "../skill-names/skill-names-text";
import { QualityPartLinks } from "./quality-part-links";
import {
  type QualityPartId,
  qualityPartsOf,
  readQualityPart,
} from "./quality-parts";
import styles from "./quality-screen.module.scss";

type AddressParameter = string | string[] | undefined;

// A skill that is not there shows the list, and so does the Archived address
// with nothing archived.
function PartContent({
  part,
  skillNames,
  feedback,
  archives,
  skillParameter,
  archivedParameter,
}: {
  readonly part: QualityPartId;
  readonly skillNames: readonly ShownSkillName[];
  readonly feedback: readonly FeedbackEntry[];
  readonly archives: readonly ReviewArchive[];
  readonly skillParameter: AddressParameter;
  readonly archivedParameter: AddressParameter;
}) {
  if (part === "reading") {
    return (
      <div className={styles.cards}>
        <ReadingQualityCard />
        <JobPageReadsCard />
      </div>
    );
  }
  if (part === "resume-reviews") {
    const hasArchive = archives.length > 0;
    return hasArchive && archivedParameter === "on" ? (
      <ArchivedBatches archives={archives} />
    ) : (
      <ResumeReviewsCard feedback={feedback} hasArchive={hasArchive} />
    );
  }
  const picked = findSkillName(skillNames, skillParameter);
  return picked === undefined ? (
    <SkillNamesCard skillNames={skillNames} />
  ) : (
    <SkillNameDetails skillName={picked} />
  );
}

export async function QualityScreen({
  partParameter,
  skillParameter,
  archivedParameter,
}: {
  readonly partParameter: AddressParameter;
  readonly skillParameter: AddressParameter;
  readonly archivedParameter: AddressParameter;
}) {
  await requireSignedInSession();
  const database = getSharedDatabase(process.env);
  const skillNames = shownSkillNamesOf(
    listSuggestedSkillNames(database, SKILL_LIST_VERSION),
  );
  const feedback = listResumeFeedback(database);
  const archives = listReviewArchives(database);
  const part = readQualityPart(partParameter);
  const parts = qualityPartsOf(part, {
    skillNameCount: skillNames.length,
    reviewEntryCount: feedback.length,
    foundShare: foundShareText(readQualityOfReaderInUse(database).quality),
  });
  return (
    <PartColumns>
      <QualityPartLinks parts={parts} />
      <PartContent
        {...{ part, skillNames, feedback, archives }}
        {...{ skillParameter, archivedParameter }}
      />
    </PartColumns>
  );
}
