import type { TileBox } from "@job-finder/design-system/tile";
import { describe, expect, test } from "vitest";
import {
  askingLineOf,
  type BoardSkill,
  boardLineWordsOf,
  type TileBoard,
  tileBoardOf,
} from "../tile-board.ts";

const idsUpTo = (count: number) =>
  Array.from({ length: count }, (_, place) => place + 1);

// Asked by the first `jobCount` postings.
function skill(
  name: string,
  jobCount: number,
  group: BoardSkill["group"] = "technology",
): BoardSkill {
  return {
    key: `technology:${name}`,
    name,
    group,
    asks: idsUpTo(jobCount).map((postingId) => ({ postingId })),
  };
}

// One skill for each percent of 100 counted postings, in one group.
const skillsOfPercents = (percents: readonly number[]) =>
  percents.map((percent, place) =>
    skill(`S${String(place).padStart(2, "0")}`, percent),
  );

function boardOf(
  skills: readonly BoardSkill[],
  countedCount = 100,
  isShowingEverything = false,
): TileBoard {
  return tileBoardOf(skills, idsUpTo(countedCount), isShowingEverything);
}

const boxesOf = (percents: readonly number[], column: "laptop" | "phone") =>
  boardOf(skillsOfPercents(percents)).groups[0].large.map(
    ({ boxes }) => boxes[column],
  );

// The boxes cut where their shares and what they leave empty reach 1.
function rowsOf(boxes: readonly TileBox[]): TileBox[][] {
  const rows: TileBox[][] = [];
  let row: TileBox[] = [];
  let taken = 0;
  for (const box of boxes) {
    row.push(box);
    taken += box.share + box.emptyShare;
    expect(taken).toBeLessThan(1 + 1e-9);
    if (Math.abs(taken - 1) < 1e-9) {
      rows.push(row);
      row = [];
      taken = 0;
    }
  }
  expect(row, "every row adds up to 1").toEqual([]);
  return rows;
}

const rowLengthsOf = (
  percents: readonly number[],
  column: "laptop" | "phone",
) => rowsOf(boxesOf(percents, column)).map((row) => row.length);

const tilesOf = (board: TileBoard) =>
  board.groups.map(({ title, large, small }) => ({
    title,
    large: large.map(({ name, share }) => `${name} ${share}`),
    small: small.map(({ name, share }) => `${name} ${share}`),
  }));

describe("tileBoardOf", () => {
  test("counts a job once for a skill, and only a counted one", () => {
    const twice: BoardSkill = {
      ...skill("React", 0),
      asks: [1, 1, 2, 7].map((postingId) => ({ postingId })),
    };

    const [group] = boardOf([twice], 4).groups;

    expect(group.large).toMatchObject([{ jobCount: 2, share: "50%" }]);
  });

  test("makes 1 job in 10 a large tile, and 9.6% a small one that reads 10%", () => {
    const tenth = boardOf([skill("Vue", 1)], 10);
    const under = boardOf([skill("Vue", 96)], 1000, true);

    expect(tilesOf(tenth)).toEqual([
      { title: "Technologies", large: ["Vue 10%"], small: [] },
    ]);
    expect(tilesOf(under)).toEqual([
      { title: "Technologies", large: [], small: ["Vue 10%"] },
    ]);
  });

  test("reads Under 1% for a share under half a percent", () => {
    const board = boardOf([skill("Vue", 4)], 1000, true);

    expect(board.groups[0].small).toMatchObject([{ share: "Under 1%" }]);
  });

  test("rounds a share of exactly half a percent up", () => {
    const fortieths = boardOf([skill("Vue", 23)], 40);
    const twoHundredths = boardOf([skill("Vue", 29)], 200);

    expect(fortieths.groups[0].large).toMatchObject([{ share: "58%" }]);
    expect(twoHundredths.groups[0].large).toMatchObject([{ share: "15%" }]);
  });

  test("stands tiles by share, the highest first, then by name, and groups in their order", () => {
    const skills = [
      skill("Degree", 20, "background"),
      skill("Vue", 30),
      skill("Astro", 30),
      skill("React", 60),
      skill("Mentoring", 20, "people"),
      skill("Testing", 20, "work"),
    ];

    expect(tilesOf(boardOf(skills)).map((group) => group.title)).toEqual([
      "The work",
      "How you work",
      "Technologies",
      "Background",
    ]);
    expect(tilesOf(boardOf(skills))[2].large).toEqual([
      "React 60%",
      "Astro 30%",
      "Vue 30%",
    ]);
  });

  test("gives the small tiles only when everything shows", () => {
    const skills = [skill("React", 50), skill("Vue", 5)];

    expect(tilesOf(boardOf(skills))).toEqual([
      { title: "Technologies", large: ["React 50%"], small: [] },
    ]);
    expect(tilesOf(boardOf(skills, 100, true))).toEqual([
      { title: "Technologies", large: ["React 50%"], small: ["Vue 5%"] },
    ]);
    expect(boardOf(skills).hasSmallTiles).toBe(true);
    expect(boardOf(skills, 100, true).hasSmallTiles).toBe(true);
  });

  test("leaves out a group with no tile showing", () => {
    const skills = [skill("React", 50), skill("Testing", 5, "work")];

    expect(boardOf(skills).groups.map(({ group }) => group)).toEqual([
      "technology",
    ]);
    expect(boardOf(skills, 100, true).groups.map(({ group }) => group)).toEqual(
      ["work", "technology"],
    );
    expect(boardOf([skill("Vue", 0)]).groups).toEqual([]);
  });

  test("has nothing more to show with no small tile", () => {
    expect(boardOf([skill("React", 50)]).hasSmallTiles).toBe(false);
  });

  test("gives the number of jobs counted", () => {
    expect(boardOf([], 480).countedCount).toBe(480);
  });
});

describe("the sizes of the large tiles", () => {
  const percents = [78, 63, 50, 46, 29];
  const rounded = (column: "laptop" | "phone") =>
    rowsOf(boxesOf(percents, column)).map((row) => ({
      shares: row.map(({ share }) => Number(share.toFixed(3))),
      empty: Number(
        row.reduce((sum, box) => sum + box.emptyShare, 0).toFixed(3),
      ),
      heights: row.map(({ leastHeight }) => Number(leastHeight.toFixed(1))),
    }));

  test("are those of the worked example at 900px", () => {
    expect(rounded("laptop")).toEqual([
      { shares: [0.3], empty: 0.7, heights: [106] },
      {
        shares: [0.314, 0.249, 0.229, 0.209],
        empty: 0,
        heights: [106, 106, 106, 106],
      },
    ]);
  });

  test("are those of the worked example at 366px", () => {
    expect(rounded("phone")).toEqual([
      { shares: [0.553, 0.447], empty: 0, heights: [92.5, 92.5] },
      { shares: [0.358, 0.329, 0.313], empty: 0, heights: [92, 92, 92] },
    ]);
  });

  test("make one row of 100, 50 and 50 percent on a laptop, and two on a phone with the last short", () => {
    expect(rowLengthsOf([100, 50, 50], "laptop")).toEqual([3]);
    expect(rowLengthsOf([100, 50, 50], "phone")).toEqual([2, 1]);
    const last = boxesOf([100, 50, 50], "phone")[2];
    expect(last.emptyShare).toBeCloseTo(0.643, 3);
  });

  test.each([
    [
      [67, 59, 35, 24, 24, 20, 16, 11],
      [3, 5],
    ],
    [
      [64, 58, 48, 48, 46, 40, 30, 29, 29, 23, 22, 15, 10],
      [5, 4, 4],
    ],
  ])("cut %j into rows of %j between equal costs", (shares, lengths) => {
    expect(rowLengthsOf(shares, "laptop")).toEqual(lengths);
  });
});

describe("the board's sentences", () => {
  test("say the number of jobs above the tiles, for one and for many", () => {
    expect(`1 ${boardLineWordsOf(1)}`).toBe(
      "1 job. Bigger tiles are asked for more.",
    );
    expect(`480 ${boardLineWordsOf(480)}`).toBe(
      "480 jobs. Bigger tiles are asked for more.",
    );
  });

  test("say in a panel how many of the jobs ask, for one and for many", () => {
    expect(askingLineOf(240, 480)).toBe("240 of 480 jobs ask for it.");
    expect(askingLineOf(1, 2)).toBe("1 of 2 jobs asks for it.");
    expect(askingLineOf(1, 1)).toBe("1 of 1 job asks for it.");
  });
});
