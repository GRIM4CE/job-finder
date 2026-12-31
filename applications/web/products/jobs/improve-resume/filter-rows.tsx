import { Button, ChipLabel } from "@job-finder/design-system/button";
import { wholeOnFocus } from "@job-finder/design-system/scrolling-row-links";
import { filterNumberOf, type ShownFilter } from "./profile-filters";
import styles from "./improve-resume.module.scss";

const ROWS = [
  ["kind", "Kinds of job"],
  ["industry", "Industries"],
] as const;

// A row of chips for the kinds and one for the industries. A row with no filter
// to show is not there.
export function FilterRows({
  filters,
  pressed,
  onPress,
}: {
  readonly filters: readonly ShownFilter[];
  readonly pressed: ReadonlySet<string>;
  readonly onPress: (key: string) => void;
}) {
  return ROWS.map(([row, label]) => {
    const own = filters.filter((filter) => filter.row === row);
    return own.length === 0 ? null : (
      <div
        key={row}
        className={styles.filterRow}
        role="group"
        aria-label={label}
        {...wholeOnFocus}
      >
        {own.map((filter) => (
          <Button
            key={filter.key}
            variant="chip"
            aria-pressed={pressed.has(filter.key)}
            onClick={() => {
              onPress(filter.key);
            }}
          >
            <ChipLabel
              name={filter.name}
              count={filterNumberOf(filter, filters, pressed)}
            />
          </Button>
        ))}
      </div>
    );
  });
}
