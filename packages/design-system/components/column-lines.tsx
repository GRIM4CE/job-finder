import type { CSSProperties } from "react";
import styles from "./column-lines.module.scss";

type LinePoint = {
  readonly liveInterviews: number;
  readonly rejections: number;
  readonly isFuture: boolean;
};

const PERCENT = 100;
const MIDDLE = 0.5;
const THIRD = 3;
const DECIMALS = 1000;

export function percentOf(value: number, top: number): number {
  return (value / top) * PERCENT;
}

export function lastPointIndex(weeks: readonly LinePoint[]): number {
  return weeks.findLastIndex((week) => !week.isFuture);
}

// When the line ends at the last column, its label sits in the gutter beside
// the graph; otherwise (the 2 weeks range before Saturday) it follows the dot.
export function endsAtLastColumn(weeks: readonly LinePoint[]): boolean {
  return lastPointIndex(weeks) === weeks.length - 1;
}

export function dotPlace(
  weeks: readonly LinePoint[],
  top: number,
): CSSProperties | undefined {
  const lastIndex = lastPointIndex(weeks);
  const last = weeks[lastIndex];
  if (last === undefined) {
    return undefined;
  }
  return {
    bottom: `${String(percentOf(last.liveInterviews, top))}%`,
    left: `${String(percentOf(lastIndex + MIDDLE, weeks.length))}%`,
  };
}

function rounded(value: number): string {
  return String(Math.round(value * DECIMALS) / DECIMALS);
}

// The slope at each point is 0 at a peak or a dip and the harmonic mean of its
// two neighbors' slopes otherwise, so a curve never leaves the range of the two
// values it joins (Fritsch and Carlson). Points are one unit apart.
function tangents(heights: readonly number[]): number[] {
  const slopes = heights.slice(1).map((height, index) => {
    return height - (heights[index] ?? 0);
  });
  return heights.map((_height, index) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    if (before === undefined || after === undefined) {
      return before ?? after ?? 0;
    }
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
}

// A point sits at the middle of its column, in a box one unit wide per column
// and 100 tall, which the SVG stretches over the field. The curve is a cubic
// per pair of points.
export function smoothPath(values: readonly number[], top: number): string {
  const heights = values.map((value) => PERCENT - percentOf(value, top));
  const slopes = tangents(heights);
  return heights
    .map((height, index) => {
      const x = index + MIDDLE;
      const previous = heights[index - 1];
      if (previous === undefined) {
        return `M${rounded(x)},${rounded(height)}`;
      }
      const previousSlope = slopes[index - 1] ?? 0;
      const slope = slopes[index] ?? 0;
      return `C${rounded(x - 1 + 1 / THIRD)},${rounded(previous + previousSlope / THIRD)} ${rounded(x - 1 / THIRD)},${rounded(height - slope / THIRD)} ${rounded(x)},${rounded(height)}`;
    })
    .join(" ");
}

type ColumnLineProps = {
  readonly weeks: readonly LinePoint[];
  readonly values: readonly number[];
  readonly top: number;
  readonly className: string;
  readonly testId: string;
};

function ColumnLine({
  weeks,
  values,
  top,
  className,
  testId,
}: ColumnLineProps) {
  return (
    <svg
      aria-hidden="true"
      className={styles.line}
      data-testid={testId}
      preserveAspectRatio="none"
      viewBox={`0 0 ${String(weeks.length)} ${String(PERCENT)}`}
    >
      <path className={className} d={smoothPath(values, top)} />
    </svg>
  );
}

type ColumnLinesProps = {
  readonly weeks: readonly LinePoint[];
  readonly top: number;
};

// The rejections line comes first, so the interviews line is drawn over it.
export function ColumnLines({ weeks, top }: ColumnLinesProps) {
  const place = dotPlace(weeks, top);
  if (place === undefined) {
    return undefined;
  }
  const drawn = weeks.slice(0, lastPointIndex(weeks) + 1);
  return (
    <>
      <ColumnLine
        weeks={weeks}
        values={drawn.map((week) => week.rejections)}
        top={top}
        className={styles.rejectionsPath}
        testId="weekly-columns-rejections-line"
      />
      <ColumnLine
        weeks={weeks}
        values={drawn.map((week) => week.liveInterviews)}
        top={top}
        className={styles.livePath}
        testId="weekly-columns-live-line"
      />
      <span
        aria-hidden="true"
        className={styles.dot}
        data-testid="weekly-columns-live-dot"
        style={place}
      />
    </>
  );
}
