// The dots that stand for the jobs that ask for a skill, in its tile and in the
// key to them.
import {
  StrengthDot,
  type StrengthDotProps,
} from "@job-finder/design-system/strength-dot";
import { Text } from "@job-finder/design-system/text";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";
import { LABEL_DOTS, type SkillTile } from "./growth-text";
import styles from "./growth.module.scss";

type TileDotsProps = Pick<SkillTile, "dots" | "counts"> & {
  readonly kind: StrengthDotProps["kind"];
};

// One dot for each job, or one dot and the number of jobs for each label. Both
// are inside the tile's button, so they are spans.
export function TileDots({ kind, dots, counts }: TileDotsProps) {
  if (counts === undefined) {
    return (
      <span className={styles.dots}>
        {dots.map(({ postingId, strength, isNewLabel }) => (
          <span
            key={postingId}
            className={isNewLabel ? styles.newLabel : styles.dot}
          >
            <StrengthDot kind={kind} strength={strength} isLarge />
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className={styles.counts}>
      {counts.map(({ strength, count }) => (
        <span key={strength} className={styles.count}>
          <StrengthDot kind={kind} strength={strength} isLarge />
          <Text as="span" variant="small-muted">
            {count}
          </Text>
        </span>
      ))}
    </span>
  );
}

// Each label with its technology dot and its skill dot.
export function DotKey() {
  return (
    <ul className={tileStyles.key}>
      {LABEL_DOTS.map(({ strength, word }) => (
        <li key={strength} className={tileStyles.keyEntry}>
          <StrengthDot kind="technology" strength={strength} isLarge />
          <StrengthDot kind="skill" strength={strength} isLarge />
          <Text as="span" variant="hint">
            {word}
          </Text>
        </li>
      ))}
    </ul>
  );
}
