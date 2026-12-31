"use client";

import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { joinClassNames } from "./class-names.ts";
import { labelsHiddenOnPhone, SIX_MONTH_WEEK_COUNT } from "./label-crowding.ts";
import {
  ColumnLines,
  dotPlace,
  endsAtLastColumn,
  lastPointIndex,
  percentOf,
} from "./column-lines.tsx";
import { Text } from "./text.tsx";
import styles from "./weekly-columns.module.scss";

export type WeeklyColumn = {
  readonly label: string;
  readonly sent: number;
  // Jobs that were in Interviewing at any point of the week or day.
  readonly liveInterviews: number;
  // Moves to Rejected in the week or day; the red line follows it.
  readonly rejections: number;
  readonly isAtGoal: boolean;
  readonly isCurrent: boolean;
  // A day after today on the 2 weeks range: its label only.
  readonly isFuture: boolean;
  // Names the column's button, and is the line a tap shows in place of the
  // footer.
  readonly accessibleName: string;
};

export type WeeklyColumnsProps = {
  readonly weeks: readonly WeeklyColumn[];
  // Absent for the 2 weeks range, which has no goal line.
  readonly goal?: number;
  readonly footer: string;
  // The distance between the labels of the scale: 5 for weeks, 2 for days.
  readonly scaleStep: number;
};

const PERCENT = 100;
const GRAPH_HEIGHT_REM = 10;
// A label's line is 0.6875rem tall.
const LABEL_HEIGHT_REM = 0.75;

const GRAPH_STYLE = {
  "--graph-height": `${String(GRAPH_HEIGHT_REM)}rem`,
} as CSSProperties;

function scaleTop(
  weeks: readonly WeeklyColumn[],
  goal: number | undefined,
  step: number,
): number {
  const largest = Math.max(
    goal ?? 0,
    ...weeks.flatMap((week) => [
      week.sent,
      week.liveInterviews,
      week.rejections,
    ]),
  );
  return Math.max(step, Math.ceil(largest / step) * step);
}

function scaleValues(top: number, step: number): number[] {
  return Array.from(
    { length: top / step + 1 },
    (_unused, index) => index * step,
  );
}

function heightOf(value: number, top: number): string {
  return `${String(percentOf(value, top))}%`;
}

type ScaleProps = {
  readonly values: readonly number[];
  readonly top: number;
  readonly goal: number | undefined;
};

// The goal's number sits at its line, moved just clear of the label of the
// multiple it would overlap.
function goalLabelBottom(
  goal: number,
  values: readonly number[],
  top: number,
): string {
  const nearest = values.reduce((best, value) =>
    Math.abs(value - goal) < Math.abs(best - goal) ? value : best,
  );
  const unit = GRAPH_HEIGHT_REM / top;
  if (Math.abs(goal - nearest) * unit >= LABEL_HEIGHT_REM) {
    return heightOf(goal, top);
  }
  const direction = goal > nearest ? 1 : -1;
  const shift = direction * LABEL_HEIGHT_REM - (goal - nearest) * unit;
  return `calc(${heightOf(goal, top)} + ${String(shift)}rem)`;
}

function Scale({ values, top, goal }: ScaleProps) {
  const isGoalOffScale = goal !== undefined && !values.includes(goal);
  const labels = values.map((value) => ({
    value,
    className: value === goal ? styles.goalValue : undefined,
    bottom: heightOf(value, top),
  }));
  if (isGoalOffScale) {
    labels.push({
      value: goal,
      className: styles.goalOnly,
      bottom: goalLabelBottom(goal, values, top),
    });
  }
  labels.sort((first, second) => first.value - second.value);
  return (
    <div
      aria-hidden="true"
      className={styles.scale}
      data-testid="weekly-columns-scale"
    >
      {labels.map((label) => (
        <span
          key={label.value}
          className={joinClassNames(styles.scaleLabel, label.className)}
          style={{ bottom: label.bottom }}
        >
          {String(label.value)}
        </span>
      ))}
    </div>
  );
}

type WeekButtonProps = {
  readonly week: WeeklyColumn;
  readonly top: number;
  readonly isChosen: boolean;
  readonly onChoose: () => void;
};

function WeekButton({ week, top, isChosen, onChoose }: WeekButtonProps) {
  if (week.isFuture) {
    return <div className={styles.future} />;
  }
  return (
    <button
      type="button"
      className={styles.week}
      aria-label={week.accessibleName}
      aria-pressed={isChosen}
      onClick={onChoose}
    >
      <span
        data-testid="weekly-column"
        className={joinClassNames(
          styles.column,
          week.isAtGoal ? styles.atGoal : undefined,
          week.isCurrent ? styles.current : undefined,
        )}
        style={{ height: heightOf(week.sent, top) }}
      />
    </button>
  );
}

function Footer({
  footer,
  chosenName,
}: {
  readonly footer: string;
  readonly chosenName: string | undefined;
}) {
  const text = chosenName ?? footer;
  const colon = chosenName === undefined ? -1 : chosenName.indexOf(":");
  return (
    <div className={styles.footer}>
      <Text as="p" variant="small-body" className={styles.footerLine}>
        {colon === -1 ? (
          text
        ) : (
          <>
            <Text as="span" variant="strong-small-body">
              {text.slice(0, colon + 1)}
            </Text>
            {text.slice(colon + 1)}
          </>
        )}
      </Text>
    </div>
  );
}

function LiveLabel({
  weeks,
  top,
}: {
  readonly weeks: readonly WeeklyColumn[];
  readonly top: number;
}) {
  const place = dotPlace(weeks, top);
  if (place === undefined || endsAtLastColumn(weeks)) {
    return undefined;
  }
  return (
    <span
      aria-hidden="true"
      className={styles.liveLabel}
      data-testid="weekly-columns-live-label"
      style={place}
    >
      {`${String(weeks[lastPointIndex(weeks)]?.liveInterviews)} live`}
    </span>
  );
}

type PlotProps = {
  readonly weeks: readonly WeeklyColumn[];
  readonly values: readonly number[];
  readonly top: number;
  readonly goal: number | undefined;
  readonly chosenIndex: number | undefined;
  readonly onChoose: (index: number) => void;
};

function Field({ weeks, values, top, goal, chosenIndex, onChoose }: PlotProps) {
  return (
    <div className={styles.field}>
      {values.map((value) => (
        <div
          key={value}
          aria-hidden="true"
          className={styles.gridline}
          style={{ bottom: heightOf(value, top) }}
        />
      ))}
      {goal === undefined ? undefined : (
        <div
          aria-hidden="true"
          className={styles.goalLine}
          data-testid="weekly-columns-goal-line"
          style={{ bottom: heightOf(goal, top) }}
        />
      )}
      <div className={styles.columns}>
        {weeks.map((week, index) => (
          <WeekButton
            key={index}
            week={week}
            top={top}
            isChosen={index === chosenIndex}
            onChoose={() => {
              onChoose(index);
            }}
          />
        ))}
      </div>
      <ColumnLines weeks={weeks} top={top} />
      <LiveLabel weeks={weeks} top={top} />
    </div>
  );
}

function Plot(props: PlotProps) {
  const width = Math.max(
    PERCENT,
    (props.weeks.length / SIX_MONTH_WEEK_COUNT) * PERCENT,
  );
  const hiddenOnPhone = labelsHiddenOnPhone(
    props.weeks.map((week) => week.label),
  );
  return (
    <div className={styles.plot} style={{ width: `${String(width)}%` }}>
      <Field {...props} />
      <div className={styles.labels}>
        {props.weeks.map((week, index) => (
          <span
            key={index}
            className={joinClassNames(
              styles.label,
              hiddenOnPhone[index] ? styles.hiddenOnPhone : undefined,
            )}
          >
            {week.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// The label of the live line's end sits at its dot's height, moved just clear
// of the goal's label when the two would touch.
function liveLabelBottom(
  live: number,
  goal: number | undefined,
  top: number,
): string {
  const unit = GRAPH_HEIGHT_REM / top;
  const gap = goal === undefined ? Infinity : (live - goal) * unit;
  if (Math.abs(gap) >= LABEL_HEIGHT_REM) {
    return heightOf(live, top);
  }
  const direction = gap > 0 ? 1 : -1;
  return `calc(${heightOf(live, top)} + ${String(direction * LABEL_HEIGHT_REM - gap)}rem)`;
}

type LineEndsProps = {
  readonly goal: number | undefined;
  readonly live: number | undefined;
  readonly top: number;
};

function LineEnds({ goal, live, top }: LineEndsProps) {
  return (
    <div aria-hidden="true" className={styles.lineEnds}>
      {goal === undefined ? undefined : (
        <span
          className={styles.lineEnd}
          style={{ bottom: heightOf(goal, top) }}
        >
          {`Goal ${String(goal)}`}
        </span>
      )}
      {live === undefined ? undefined : (
        <span
          className={styles.lineEnd}
          data-testid="weekly-columns-live-label"
          style={{ bottom: liveLabelBottom(live, goal, top) }}
        >
          {`${String(live)} live`}
        </span>
      )}
    </div>
  );
}

// The graph opens on its newest weeks.
function useScrolledToNewest() {
  const scrollerReference = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = scrollerReference.current;
    if (scroller !== null) {
      scroller.scrollLeft = scroller.scrollWidth;
    }
  }, []);
  return scrollerReference;
}

type GraphProps = Pick<WeeklyColumnsProps, "weeks" | "goal" | "scaleStep"> & {
  readonly chosenIndex: number | undefined;
  readonly onChoose: (index: number) => void;
};

function Graph({ weeks, goal, scaleStep, chosenIndex, onChoose }: GraphProps) {
  const scrollerReference = useScrolledToNewest();
  const top = scaleTop(weeks, goal, scaleStep);
  const values = scaleValues(top, scaleStep);
  return (
    <div className={styles.graph} style={GRAPH_STYLE}>
      <Scale values={values} top={top} goal={goal} />
      <div
        ref={scrollerReference}
        className={styles.scroller}
        data-testid="weekly-columns-scroll"
      >
        <Plot
          weeks={weeks}
          values={values}
          top={top}
          goal={goal}
          chosenIndex={chosenIndex}
          onChoose={onChoose}
        />
      </div>
      <div className={styles.gutter}>
        <LineEnds
          goal={goal}
          live={
            endsAtLastColumn(weeks)
              ? weeks[lastPointIndex(weeks)]?.liveInterviews
              : undefined
          }
          top={top}
        />
      </div>
    </div>
  );
}

// Tapping a column chooses it, and tapping the chosen one clears it.
export function WeeklyColumns({
  weeks,
  goal,
  footer,
  scaleStep,
}: WeeklyColumnsProps) {
  const [chosenIndex, setChosenIndex] = useState<number | undefined>();
  const chosenName =
    chosenIndex === undefined ? undefined : weeks[chosenIndex]?.accessibleName;
  return (
    <div>
      <Graph
        weeks={weeks}
        goal={goal}
        scaleStep={scaleStep}
        chosenIndex={chosenIndex}
        onChoose={(index) => {
          setChosenIndex((chosen) => (chosen === index ? undefined : index));
        }}
      />
      <Footer footer={footer} chosenName={chosenName} />
    </div>
  );
}
