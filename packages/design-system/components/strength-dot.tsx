import { joinClassNames } from "./class-names.ts";
import styles from "./strength-dot.module.scss";

export type StrengthDotProps = {
  readonly kind: "technology" | "skill";
  readonly strength: "strong" | "middle" | "pale";
  // 10px across, as on Improve your skills (record 0181), in place of 6px.
  readonly isLarge?: boolean;
};

const DOT_CLASS_NAMES = {
  technology: {
    strong: styles.technologyStrong,
    middle: styles.technologyMiddle,
    pale: styles.technologyPale,
  },
  skill: {
    strong: styles.skillStrong,
    middle: styles.skillMiddle,
    pale: styles.skillPale,
  },
} as const;

// One match or one job, shaded by how strong it is (record 0140). It has no words, so
// what holds it says them to a screen reader.
export function StrengthDot({ kind, strength, isLarge }: StrengthDotProps) {
  const className = joinClassNames(
    DOT_CLASS_NAMES[kind][strength],
    isLarge ? styles.large : undefined,
  );
  return <span aria-hidden="true" className={className} />;
}
