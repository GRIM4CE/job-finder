import { Link } from "@job-finder/design-system/link";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { RouteLink } from "../../../layout/route-link";
import { qualityPartAddress } from "../quality-parts/quality-parts";
import { postingCountText, type ShownSkillName } from "./skill-names-text";
import styles from "./skill-names.module.scss";

// The postings' words and the model's names are shown as text only.
export function SkillNameDetails({
  skillName,
}: {
  readonly skillName: ShownSkillName;
}) {
  return (
    <div className={styles.details}>
      <Text as="p" variant="hint" className={styles.back}>
        <Link
          as={RouteLink}
          variant="navigation"
          href={qualityPartAddress("skill-names")}
        >
          Back to skill names
        </Link>
      </Text>
      <SectionCard
        heading={skillName.shownName}
        headingAside={
          <Text as="span" variant="small-body">
            {postingCountText(skillName)}
          </Text>
        }
      >
        <ul className={styles.postings}>
          {skillName.postings.map(({ postingId, line, company }) => (
            <li key={postingId} className={styles.posting}>
              <Text as="p" variant="small-body" className={styles.line}>
                {line}
              </Text>
              <Text as="p" variant="hint" className={styles.line}>
                {company}
              </Text>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
