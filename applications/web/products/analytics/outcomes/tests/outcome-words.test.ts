import type { OutcomeSummary } from "@job-finder/database/application-outcomes";
import { describe, expect, test } from "vitest";
import {
  outcomeRates,
  replyTimeSentence,
  sentSentence,
  standingRows,
} from "../outcome-words";

function summaryOf(overrides: Partial<OutcomeSummary>): OutcomeSummary {
  return {
    sent: 12,
    waiting: 4,
    replied: 7,
    interviewed: 4,
    offered: 0,
    rejected: 5,
    standing: {
      interviewing: 2,
      offer: 0,
      accepted: 0,
      applied: 4,
      noResponse: 1,
      withdrawn: 0,
      rejectedAfterInterview: 2,
      rejectedWithoutInterview: 3,
    },
    replyDays: [],
    ...overrides,
  };
}

function daysOf(...days: number[]): number[] {
  return days;
}

describe("sentSentence", () => {
  test("says how many were sent and how many are waiting", () => {
    expect(sentSentence(200, 34)).toEqual({
      strongPart: "200 applications",
      rest: " sent in this range. 34 are still waiting for a reply, so these rates can still rise.",
    });
  });

  test('says "1 application" and "1 is still waiting"', () => {
    expect(sentSentence(1, 1)).toEqual({
      strongPart: "1 application",
      rest: " sent in this range. 1 is still waiting for a reply, so these rates can still rise.",
    });
  });

  test("leaves out the waiting sentence at 0 waiting", () => {
    expect(sentSentence(5, 0).rest).toBe(" sent in this range.");
    expect(sentSentence(0, 0)).toEqual({
      strongPart: "0 applications",
      rest: " sent in this range.",
    });
  });
});

describe("outcomeRates", () => {
  test("gives whole-number percentages from 10 applications up", () => {
    expect(outcomeRates(summaryOf({}))).toEqual([
      { figure: "58%", words: "got a reply", countText: "7 of 12" },
      { figure: "33%", words: "reached an interview", countText: "4 of 12" },
      { figure: "42%", words: "were rejected", countText: "5 of 12" },
      { figure: "0%", words: "became an offer", countText: "0 of 12" },
    ]);
  });

  test("gives the bare count below 10 applications", () => {
    const rates = outcomeRates(summaryOf({ sent: 9, replied: 3 }));

    expect(rates[0]).toEqual({
      figure: "3",
      words: "got a reply",
      countText: "3 of 9",
    });
  });

  test("gives each figure as 0 and each count as 0 of 0 with nothing sent", () => {
    const rates = outcomeRates(
      summaryOf({ sent: 0, replied: 0, interviewed: 0, rejected: 0 }),
    );

    expect(rates).toEqual([
      { figure: "0", words: "got a reply", countText: "0 of 0" },
      { figure: "0", words: "reached an interview", countText: "0 of 0" },
      { figure: "0", words: "were rejected", countText: "0 of 0" },
      { figure: "0", words: "became an offer", countText: "0 of 0" },
    ]);
  });
});

describe("standingRows", () => {
  test("lists the five rows that always show, in order, with Interviewing now strong", () => {
    const rows = standingRows(summaryOf({}));

    expect(rows.map((row) => [row.label, row.count, row.isStrong])).toEqual([
      ["Interviewing now", 2, true],
      ["Still waiting", 4, false],
      ["No response", 1, false],
      ["Rejected, no interview", 3, false],
      ["Rejected after one", 2, false],
    ]);
  });

  test("adds Offer, Accepted and Withdrawn only while they hold a job", () => {
    const summary = summaryOf({});
    const rows = standingRows({
      ...summary,
      standing: { ...summary.standing, offer: 1, accepted: 1, withdrawn: 1 },
    });

    expect(rows.map((row) => row.label)).toEqual([
      "Interviewing now",
      "Offer",
      "Accepted",
      "Still waiting",
      "No response",
      "Rejected, no interview",
      "Rejected after one",
      "Withdrawn",
    ]);
  });

  test("gives each share from 10 applications up and none below", () => {
    expect(standingRows(summaryOf({}))[1]?.shareText).toBe("33%");
    expect(standingRows(summaryOf({ sent: 9 }))[1]?.shareText).toBeUndefined();
  });
});

describe("replyTimeSentence", () => {
  const spread = daysOf(0, 1, 2, 3, 3, 3, 5, 9, 14, 15);

  test('says "within 3 days" when half of 10 replies came in 3 days', () => {
    expect(replyTimeSentence(spread)).toEqual({
      strongPart: "Half of replies came within 3 days",
      rest: ", and 9 of 10 within two weeks.",
    });
  });

  test('says "within 1 day"', () => {
    expect(
      replyTimeSentence(daysOf(0, 0, 0, 1, 1, 1, 1, 2, 4, 6)).strongPart,
    ).toBe("Half of replies came within 1 day");
  });

  test('says "the same day" when half came on the day', () => {
    expect(
      replyTimeSentence(daysOf(0, 0, 0, 0, 0, 1, 2, 3, 4, 5)).strongPart,
    ).toBe("Half of replies came the same day");
  });

  test("counts 14 days within two weeks and 15 days not", () => {
    expect(
      replyTimeSentence(daysOf(14, 14, 14, 14, 14, 15, 15, 15, 15, 15)).rest,
    ).toBe(", and 5 of 10 within two weeks.");
  });

  test("takes the smaller middle day when the replies split in half", () => {
    expect(
      replyTimeSentence(daysOf(1, 1, 1, 1, 1, 4, 4, 4, 4, 4)).strongPart,
    ).toBe("Half of replies came within 1 day");
  });

  test("shows only the count below 10 replies", () => {
    expect(replyTimeSentence(daysOf(1, 2, 3))).toEqual({
      strongPart: "",
      rest: "Reply times show after 10 replies. This range has 3.",
    });
    expect(replyTimeSentence(daysOf(1)).rest).toBe(
      "Reply times show after 10 replies. This range has 1.",
    );
  });
});
