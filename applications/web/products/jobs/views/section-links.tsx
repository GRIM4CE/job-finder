import type { ViewCounts } from "@job-finder/database/saved-job-queries";
import { Link } from "@job-finder/design-system/link";
import { NavigationDivider } from "../../../layout/navigation-divider";
import { RouteLink } from "../../../layout/route-link";
import { shownSections, viewName, type JobsSection } from "./jobs-views";
import { viewAddress } from "./page-number";
import styles from "./section-links.module.scss";

type SectionListProps = {
  readonly sections: readonly JobsSection[];
  readonly counts: ViewCounts;
  readonly currentSection?: JobsSection;
};

function SectionList({ sections, counts, currentSection }: SectionListProps) {
  return (
    <ul className={styles.list}>
      {sections.map((section) => (
        <li key={section}>
          <Link
            as={RouteLink}
            variant="item"
            isCurrent={section === currentSection}
            href={viewAddress(section)}
          >
            <span className={styles.entry}>
              <span>{viewName(section)}</span>{" "}
              <span>{String(counts[section])}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

// The sidebar and the phone's menu both draw this list.
export function SectionLinks({
  counts,
  currentSection,
}: Pick<SectionListProps, "counts" | "currentSection">) {
  const sections = shownSections(counts, currentSection);
  const stages = sections.filter((section) => section !== "closed");
  return (
    <>
      <SectionList
        sections={stages}
        counts={counts}
        currentSection={currentSection}
      />
      {sections.includes("closed") ? (
        <>
          <NavigationDivider />
          <SectionList
            sections={["closed"]}
            counts={counts}
            currentSection={currentSection}
          />
        </>
      ) : undefined}
    </>
  );
}
