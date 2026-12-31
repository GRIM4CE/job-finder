import type { ReactNode } from "react";
import styles from "./highlight.module.scss";

// The last three mark a skill's name: a technology or a skill that is asked for,
// and one that is not (record 0140).
export type HighlightTone =
  "found" | "note" | "warning" | "technology" | "skill" | "plain-skill";

const TONE_CLASS_NAMES: Readonly<Record<HighlightTone, string>> = {
  found: styles.found,
  note: styles.note,
  warning: styles.warning,
  technology: styles.technology,
  skill: styles.skill,
  "plain-skill": styles.plainSkill,
};

// Marked words inside a line of text: the words a search found, a sentence that
// is a note or a warning, or a skill's name.
export function Highlight({
  tone = "found",
  children,
}: {
  readonly tone?: HighlightTone;
  readonly children: ReactNode;
}) {
  return <mark className={TONE_CLASS_NAMES[tone]}>{children}</mark>;
}
