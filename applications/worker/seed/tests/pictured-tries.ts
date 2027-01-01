import type { SiteWeeks } from "@job-finder/database/job-page-read-counts";

// The numbers the card Job pages was drawn with, this week first.

const BOARD_READS = {
  thisWeek: 9,
  oneWeekAgo: 11,
  twoWeeksAgo: 8,
  threeWeeksAgo: 10,
};

export const PICTURED_BOARD_READS: readonly number[] =
  Object.values(BOARD_READS);

export const PICTURED_SITES: readonly SiteWeeks[] = [
  {
    site: "linkedin",
    weeks: [
      {
        firstTry: { triedCount: 31, readCount: 4 },
        secondTry: { triedCount: 27, readCount: 12 },
        unreadJobCount: 15,
      },
      {
        firstTry: { triedCount: 28, readCount: 6 },
        secondTry: { triedCount: 22, readCount: 13 },
        unreadJobCount: 9,
      },
      {
        firstTry: { triedCount: 30, readCount: 19 },
        secondTry: { triedCount: 11, readCount: 7 },
        unreadJobCount: 4,
      },
      {
        firstTry: { triedCount: 27, readCount: 24 },
        secondTry: { triedCount: 3, readCount: 2 },
        unreadJobCount: 1,
      },
    ],
  },
  {
    site: "built_in",
    weeks: [
      {
        firstTry: { triedCount: 5, readCount: 5 },
        secondTry: { triedCount: 0, readCount: 0 },
        unreadJobCount: 0,
      },
      {
        firstTry: { triedCount: 8, readCount: 7 },
        secondTry: { triedCount: 1, readCount: 1 },
        unreadJobCount: 0,
      },
      {
        firstTry: { triedCount: 6, readCount: 6 },
        secondTry: { triedCount: 0, readCount: 0 },
        unreadJobCount: 0,
      },
      {
        firstTry: { triedCount: 4, readCount: 4 },
        secondTry: { triedCount: 0, readCount: 0 },
        unreadJobCount: 0,
      },
    ],
  },
];
