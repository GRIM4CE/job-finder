// A line of the top in runs of regular and bold type: cut, measured and drawn.
import type { BoldSpan } from "@job-finder/database/resume-queries";
import type { TextStyle } from "./layout-measures.ts";

export type Run = { readonly text: string; readonly isBold: boolean };

// How the drawing measures and writes text of one style.
export type Pen = {
  readonly widthOf: (text: string, style: TextStyle) => number;
  readonly write: (text: string, style: TextStyle, x: number) => void;
};

const SPACES = /\s+/g;

function styleOf(style: TextStyle, { isBold }: Run): TextStyle {
  return isBold ? { ...style, font: "ibm-plex-sans-semi-bold" } : style;
}

// The text from one place to another, cut where bold starts and ends, with one
// space wherever it has white space. The spans are in reading order.
export function runsOf(
  text: string,
  spans: readonly BoldSpan[],
  from: number,
  to: number,
): Run[] {
  const edges = spans
    .flatMap(({ start, end }) => [start, end])
    .filter((at) => at > from && at < to);
  const cuts = [from, ...edges, to];
  return cuts.slice(1).flatMap((end, index) => {
    const start = cuts[index];
    const part = text.slice(start, end).replaceAll(SPACES, " ");
    const isBold = spans.some((span) => span.start <= start && span.end >= end);
    return part === "" ? [] : [{ text: part, isBold }];
  });
}

export function textOf(runs: readonly Run[]): string {
  return runs.map(({ text }) => text).join("");
}

// The runs' width as they are drawn.
export function widthOfRuns(
  runs: readonly Run[],
  style: TextStyle,
  { widthOf }: Pick<Pen, "widthOf">,
): number {
  return runs.reduce(
    (width, run) => width + widthOf(run.text, styleOf(style, run)),
    0,
  );
}

// Each run where the one before it ends.
export function drawRuns(
  runs: readonly Run[],
  style: TextStyle,
  x: number,
  pen: Pen,
): void {
  let at = x;
  for (const run of runs) {
    pen.write(run.text, styleOf(style, run), at);
    at += widthOfRuns([run], style, pen);
  }
}
