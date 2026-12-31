import type { ReactNode } from "react";
import styles from "./chip.module.scss";
import { joinClassNames } from "./class-names.ts";

// muted: a quiet label beside a name, such as "This device". The rest are tags
// by kind: a technology, a skill, "Can lead" (record 0129), and, of record
// 0135, a condition that is met, a warning and a technology the bank lacks.
export type ChipVariant =
  | "muted"
  | "technology"
  | "skill"
  | "can-lead"
  | "condition"
  | "warning"
  | "missing";

const VARIANT_CLASS_NAMES: Readonly<Record<ChipVariant, string>> = {
  muted: styles.muted,
  technology: styles.technology,
  skill: styles.skill,
  "can-lead": styles.canLead,
  condition: styles.condition,
  warning: styles.warning,
  missing: styles.missing,
};

export type ChipProps = {
  readonly variant: ChipVariant;
  readonly className?: string;
  readonly children: ReactNode;
};

// className is for the screen's layout only.
export function Chip({ variant, className, children }: ChipProps) {
  return (
    <span className={joinClassNames(VARIANT_CLASS_NAMES[variant], className)}>
      {children}
    </span>
  );
}
