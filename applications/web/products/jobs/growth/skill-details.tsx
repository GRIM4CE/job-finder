// What a skill's open tile holds under its name: the closest bullet and the
// jobs that ask for it.
import { Link } from "@job-finder/design-system/link";
import { StrengthDot } from "@job-finder/design-system/strength-dot";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import { PanelPart } from "../skill-tiles/tile-panel";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";
import type { RankedSkill } from "./growth-ranking";
import { type JobRow, jobRowsOf } from "./growth-text";
import styles from "./growth.module.scss";

type SkillDetailsProps = {
  readonly skill: RankedSkill;
  // Undefined when no bullet comes near the skill.
  readonly closestWords: string | undefined;
};

// The line is the posting's own words, and the title and company are from it
// too (record 0004): text only, never markup.
function AskingJob({
  kind,
  job,
}: {
  readonly kind: RankedSkill["kind"];
  readonly job: JobRow;
}) {
  return (
    <li className={styles.job}>
      <Text as="span" variant="small-body">
        <StrengthDot kind={kind} strength={job.strength} isLarge />
        <span className={styles.screenReaderOnly}>{job.labelWord}</span>
      </Text>
      <div className={styles.jobText}>
        <Text as="p" variant="small-body" className={tileStyles.words}>
          <Link
            as={RouteLink}
            variant="navigation"
            href={`/jobs/${String(job.postingId)}`}
          >
            {job.title}
          </Link>
          {`, ${job.company}`}
        </Text>
        {job.line === undefined ? null : (
          <Text as="p" variant="small-body" className={tileStyles.words}>
            {job.line}
          </Text>
        )}
      </div>
    </li>
  );
}

export function SkillDetails({ skill, closestWords }: SkillDetailsProps) {
  return (
    <>
      {closestWords === undefined ? null : (
        <PanelPart label="Your closest bullet">
          <Text as="p" variant="small-body" className={tileStyles.words}>
            {closestWords}
          </Text>
        </PanelPart>
      )}
      <PanelPart label="Jobs that ask for it">
        <ul className={tileStyles.panelList}>
          {jobRowsOf(skill).map((job) => (
            <AskingJob key={job.postingId} kind={skill.kind} job={job} />
          ))}
        </ul>
      </PanelPart>
    </>
  );
}
