import type { ResumeLayout } from "@job-finder/database/resume-layout-queries";
import { ResumeText } from "@job-finder/design-system/resume-text";
import {
  CONTACT_SEPARATOR,
  type ResumeSheet,
} from "@job-finder/resume-building/resume-sheet";
import styles from "./resume-tab.module.scss";

// The name, the title under it, then the contacts on one line that wraps, over
// a dark line. On the PDF's page none of the three wraps.
export function SheetHeader({
  name,
  title,
  contacts,
  layout,
}: Omit<ResumeSheet, "sections"> & {
  readonly layout: ResumeLayout | undefined;
}) {
  if (name === undefined && title === undefined && contacts.length === 0) {
    return null;
  }
  const contactLine =
    contacts.length === 0 ? undefined : contacts.join(CONTACT_SEPARATOR);
  const parts = [
    ["name", name, styles.words],
    ["title", title, `${styles.words} ${styles.headerTitle}`],
    ["contact", contactLine, `${styles.words} ${styles.headerContact}`],
  ] as const;
  return (
    <div className={styles.paperHeader}>
      {parts.map(([part, words, className]) =>
        words === undefined ? null : (
          <ResumeText
            key={part}
            as="p"
            variant={part}
            isPaged={layout !== undefined}
            share={layout?.[part]}
            className={className}
          >
            {words}
          </ResumeText>
        ),
      )}
    </div>
  );
}
