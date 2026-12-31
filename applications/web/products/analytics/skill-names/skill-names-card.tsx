import { Link } from "@job-finder/design-system/link";
import { SectionCard } from "@job-finder/design-system/section-card";
import { Text } from "@job-finder/design-system/text";
import { ValueRow, ValueRows } from "@job-finder/design-system/value-rows";
import { RouteLink } from "../../../layout/route-link";
import { ClipboardTextButton } from "../clipboard-text-button/clipboard-text-button";
import { skillNameAddress } from "../quality-parts/quality-parts";
import {
  postingCountText,
  type ShownSkillName,
  skillNamesCopyText,
} from "./skill-names-text";
import styles from "./skill-names.module.scss";

function NameRow({ skillName }: { readonly skillName: ShownSkillName }) {
  return (
    <ValueRow
      name={
        <Link
          as={RouteLink}
          variant="navigation"
          href={skillNameAddress(skillName.name)}
        >
          {skillName.shownName}
        </Link>
      }
    >
      <Text as="span" variant="small-body">
        {postingCountText(skillName)}
      </Text>
    </ValueRow>
  );
}

export function SkillNamesCard({
  skillNames,
}: {
  readonly skillNames: readonly ShownSkillName[];
}) {
  const hasNames = skillNames.length > 0;
  return (
    <SectionCard
      heading="Skill names to add"
      headingAside={
        hasNames ? (
          <ClipboardTextButton text={skillNamesCopyText(skillNames)} />
        ) : undefined
      }
    >
      {hasNames ? (
        <ValueRows className={styles.rows}>
          {skillNames.map((skillName) => (
            <NameRow key={skillName.name} skillName={skillName} />
          ))}
        </ValueRows>
      ) : (
        <Text as="p" variant="small-body" className={styles.nothing}>
          Nothing to add.
        </Text>
      )}
    </SectionCard>
  );
}
