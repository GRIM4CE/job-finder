import {
  countJobPageReadsByWeek,
  type JobPageReadCounts,
  type WeekTries,
} from "@job-finder/database/job-page-read-counts";
import { openTestDatabase } from "@job-finder/database/test-database";
import { describe, expect, test } from "vitest";
import { jobPageReadsText } from "../job-page-reads-words";

const WEEK_STARTS = ["2026-12-27", "2026-12-20", "2026-12-13", "2026-12-06"];

function week(
  [firstTried, firstRead] = [0, 0],
  [secondTried, secondRead] = [0, 0],
  unreadJobCount = 0,
): WeekTries {
  return {
    firstTry: { triedCount: firstTried, readCount: firstRead },
    secondTry: { triedCount: secondTried, readCount: secondRead },
    unreadJobCount,
  };
}

function countsWith(
  thisWeek: WeekTries,
  otherSites: readonly string[] = [],
): JobPageReadCounts {
  const weeks = [thisWeek, week(), week(), week()];
  return {
    weekStarts: WEEK_STARTS,
    boardReadCounts: [9, 0, 0, 0],
    sites: ["linkedin", ...otherSites].map((site) => ({ site, weeks })),
  };
}

function linesFor(thisWeek: WeekTries) {
  const { firstLine, isWarning, secondLine } = jobPageReadsText(
    countsWith(thisWeek),
  );
  return { firstLine, isWarning, secondLine };
}

describe("the first line", () => {
  test.each([
    ["more than half", 31, 4, "refused 27 of 31 first tries", true],
    ["just over half", 5, 2, "refused 3 of 5 first tries", true],
    ["exactly half", 30, 15, "refused 15 of 30 first tries", false],
    ["fewer than half", 31, 28, "refused 3 of 31 first tries", false],
    ["the only one", 1, 0, "refused 1 of 1 first try", true],
  ])(
    "with %s of the first tries refused",
    (_name, tried, readCount, words, isWarning) => {
      expect(linesFor(week([tried, readCount]))).toMatchObject({
        firstLine: `LinkedIn ${words} this week.`,
        isWarning,
      });
    },
  );

  test("says that no page was asked for, with no warning", () => {
    expect(linesFor(week())).toMatchObject({
      firstLine: "LinkedIn was asked for no page this week.",
      isWarning: false,
    });
  });
});

describe("the second line", () => {
  test.each<[[number, number], string]>([
    [[27, 12], "A second try was read 12 of 27 times."],
    [[1, 1], "A second try was read 1 of 1 time."],
    [[1, 0], "A second try was read 0 of 1 time."],
    [[0, 0], "No second try was made this week."],
  ])("for the second tries %j", (secondTry, words) => {
    expect(linesFor(week([31, 4], secondTry)).secondLine).toBe(words);
  });
});

describe("the card before any answer is kept", () => {
  test("has its two lines and one table, LinkedIn's, of dashes and zeros", () => {
    const database = openTestDatabase();
    const text = jobPageReadsText(
      countJobPageReadsByWeek(
        database,
        new Date("2026-12-30T12:00:00.000Z"),
        "UTC",
      ),
    );
    database.close();

    const values = ["0", "–", "–", "0"];
    expect(text).toEqual({
      firstLine: "LinkedIn was asked for no page this week.",
      isWarning: false,
      secondLine: "No second try was made this week.",
      tables: [
        {
          name: "LinkedIn",
          columns: [
            "Week",
            "On the company's board",
            "First try",
            "Second try",
            "Not read",
          ],
          rows: [
            "This week",
            "Dec 20 to 26",
            "Dec 13 to 19",
            "Dec 6 to 12",
          ].map((name) => ({ name, values })),
        },
      ],
    });
  });
});

describe("the tables", () => {
  test("name a week by its days, with both months across two", () => {
    const counts = {
      ...countsWith(week()),
      weekStarts: ["2026-12-06", "2026-11-29", "2026-12-27", "2026-11-01"],
    };

    const [table] = jobPageReadsText(counts).tables;

    expect(table?.rows.map((row) => row.name)).toEqual([
      "This week",
      "Nov 29 to Dec 5",
      "Dec 27 to Jan 2",
      "Nov 1 to 7",
    ]);
  });

  test("say how many were read of how many were tried, with a dash for no try", () => {
    const [table] = jobPageReadsText(
      countsWith(week([31, 4], [0, 0], 15)),
    ).tables;

    expect(table?.rows[0]?.values).toEqual(["9", "4 of 31", "–", "15"]);
  });

  test("give LinkedIn five columns, and every other site four and its name", () => {
    const { tables } = jobPageReadsText(
      countsWith(week([5, 5]), ["built_in", "jobs.example.test"]),
    );

    const otherColumns = ["Week", "First try", "Second try", "Not read"];
    expect(tables.map(({ name, columns }) => [name, columns])).toEqual([
      [
        "LinkedIn",
        [
          "Week",
          "On the company's board",
          "First try",
          "Second try",
          "Not read",
        ],
      ],
      ["Built In", otherColumns],
      ["jobs.example.test", otherColumns],
    ]);
    expect(tables[1]?.rows[0]?.values).toEqual(["5 of 5", "–", "0"]);
  });
});
