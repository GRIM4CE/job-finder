// How a group's large tiles are cut into rows and sized, for a laptop and a
// phone. No database, and only types from the packages, so the browser can run
// it.
import type { TileBox, TileBoxes } from "@job-finder/design-system/tile";

// In pixels, but for the area, which is square pixels for each percent. Each is
// of a tile's box, and a row is the column and one gap.
type Column = {
  readonly rowWidth: number;
  readonly areaPerPercent: number;
  readonly leastWidth: number;
  readonly leastHeight: number;
};

const GAP = 6;
const LAPTOP_COLUMN_WIDTH = 900;
const PHONE_COLUMN_WIDTH = 366;
const LAPTOP: Column = {
  rowWidth: LAPTOP_COLUMN_WIDTH + GAP,
  areaPerPercent: 390,
  leastWidth: 146,
  leastHeight: 112,
};
const PHONE: Column = {
  rowWidth: PHONE_COLUMN_WIDTH + GAP,
  areaPerPercent: 260,
  leastWidth: 116,
  leastHeight: 98,
};
// A row whose boxes take more of it than this is widened to fill it.
const MOST_SHORT_FILL = 0.62;
const EMPTY_COST = 1.5;
const BEST_SHAPE = 1.35;
const NARROW_COST = 30;
// Two widths, or two costs, closer than this are equal.
const TOLERANCE = 0.000001;
export const PERCENT = 100;

type Row = {
  readonly height: number;
  // As measured, before any widening.
  readonly widths: readonly number[];
  // The share of the row the widths take.
  readonly fill: number;
};

function rowOf(areas: readonly number[], column: Column): Row {
  const total = areas.reduce((sum, area) => sum + area, 0);
  const height = Math.max(total / column.rowWidth, column.leastHeight);
  const widths = areas.map((area) => area / height);
  return { height, widths, fill: total / height / column.rowWidth };
}

const isShort = ({ fill }: Row): boolean => fill <= MOST_SHORT_FILL;

function costOf({ height, widths, fill }: Row, column: Column): number {
  return widths.reduce(
    (cost, width) =>
      cost +
      Math.log(width / height / BEST_SHAPE) ** 2 +
      (width < column.leastWidth - TOLERANCE ? NARROW_COST : 0),
    EMPTY_COST * (1 - fill),
  );
}

type Cut = {
  readonly cost: number;
  readonly shortCount: number;
  readonly rows: readonly Row[];
};

// The best cut of the areas from `start` on, given the best of each later start:
// the lowest cost, then the fewest short rows, then the fewest first tiles.
function bestCutFrom(
  areas: readonly number[],
  start: number,
  best: readonly Cut[],
  column: Column,
): Cut {
  const cuts = areas.slice(start).map((_, place) => {
    const end = start + place + 1;
    const row = rowOf(areas.slice(start, end), column);
    const rest = best[end];
    return {
      cost: costOf(row, column) + rest.cost,
      shortCount: Number(isShort(row)) + rest.shortCount,
      rows: [row, ...rest.rows],
    };
  });
  const lowest = Math.min(...cuts.map(({ cost }) => cost));
  // The cuts are in order of their first row's length, which the sort keeps.
  const [chosen] = cuts
    .filter(({ cost }) => cost - lowest < TOLERANCE)
    .toSorted((first, second) => first.shortCount - second.shortCount);
  return chosen;
}

function rowsOf(areas: readonly number[], column: Column): readonly Row[] {
  const best: Cut[] = [];
  best[areas.length] = { cost: 0, shortCount: 0, rows: [] };
  for (let start = areas.length - 1; start >= 0; start -= 1) {
    best[start] = bestCutFrom(areas, start, best, column);
  }
  return best[0].rows;
}

function boxesOfRow(row: Row, column: Column): TileBox[] {
  const widening = isShort(row) ? 1 : 1 / row.fill;
  return row.widths.map((width, place) => ({
    share: (width * widening) / column.rowWidth,
    leastHeight: row.height - GAP,
    emptyShare:
      isShort(row) && place === row.widths.length - 1 ? 1 - row.fill : 0,
  }));
}

function columnBoxesOf(shares: readonly number[], column: Column): TileBox[] {
  const leastArea = column.leastWidth * column.leastHeight;
  const areas = shares.map((share) =>
    Math.max(column.areaPerPercent * share * PERCENT, leastArea),
  );
  return rowsOf(areas, column).flatMap((row) => boxesOfRow(row, column));
}

// The boxes of one tile for each share, in order.
export function tileBoxesOf(shares: readonly number[]): TileBoxes[] {
  const laptop = columnBoxesOf(shares, LAPTOP);
  const phone = columnBoxesOf(shares, PHONE);
  return shares.map((_, place) => ({
    laptop: laptop[place],
    phone: phone[place],
  }));
}
