import { afterEach, describe, expect, test } from "vitest";
import { weekDetailText } from "../week-detail-words";

const NO_REJECTIONS = { rejections: 0, rejectionsAfterInterview: 0 };

describe("weekDetailText", () => {
  test("says what a week sent and how many interviews were live", () => {
    expect(
      weekDetailText({
        start: "2026-11-23",
        isDay: false,
        sent: 8,
        liveInterviews: 2,
        ...NO_REJECTIONS,
      }),
    ).toBe("Week of Nov 23: 8 sent, 2 interviews live, 0 rejections.");
  });

  test("says what a day sent, with its weekday", () => {
    expect(
      weekDetailText({
        start: "2026-12-09",
        isDay: true,
        sent: 1,
        liveInterviews: 2,
        rejections: 1,
        rejectionsAfterInterview: 1,
      }),
    ).toBe(
      "Wed Dec 9: 1 sent, 2 interviews live, 1 rejection (1 after an interview).",
    );
  });

  test.each([
    [1, "1 interview live"],
    [0, "0 interviews live"],
  ])("says %i live interviews as %s", (liveInterviews, text) => {
    expect(
      weekDetailText({
        start: "2026-11-23",
        isDay: false,
        sent: 3,
        liveInterviews,
        ...NO_REJECTIONS,
      }),
    ).toBe(`Week of Nov 23: 3 sent, ${text}, 0 rejections.`);
  });

  test.each([
    [1, 1, "1 rejection (1 after an interview)"],
    [3, 1, "3 rejections (1 after an interview)"],
    [2, 0, "2 rejections"],
    [0, 0, "0 rejections"],
  ])(
    "says %i rejections, %i of them after an interview, as %s",
    (rejections, rejectionsAfterInterview, text) => {
      expect(
        weekDetailText({
          start: "2026-11-23",
          isDay: false,
          sent: 3,
          liveInterviews: 1,
          rejections,
          rejectionsAfterInterview,
        }),
      ).toBe(`Week of Nov 23: 3 sent, 1 interview live, ${text}.`);
    },
  );

  test("says the same of a day", () => {
    expect(
      weekDetailText({
        start: "2026-12-09",
        isDay: true,
        sent: 0,
        liveInterviews: 0,
        rejections: 3,
        rejectionsAfterInterview: 1,
      }),
    ).toBe(
      "Wed Dec 9: 0 sent, 0 interviews live, 3 rejections (1 after an interview).",
    );
  });

  describe("in a process time zone 8 hours west of UTC", () => {
    const originalZone = process.env.TZ;

    afterEach(() => {
      process.env.TZ = originalZone;
    });

    test("still writes the date it was given", () => {
      process.env.TZ = "UTC+8";
      expect(
        weekDetailText({
          start: "2026-11-23",
          isDay: false,
          sent: 0,
          liveInterviews: 0,
          ...NO_REJECTIONS,
        }),
      ).toBe("Week of Nov 23: 0 sent, 0 interviews live, 0 rejections.");
      expect(
        weekDetailText({
          start: "2026-11-23",
          isDay: true,
          sent: 0,
          liveInterviews: 0,
          ...NO_REJECTIONS,
        }),
      ).toBe("Mon Nov 23: 0 sent, 0 interviews live, 0 rejections.");
    });
  });
});
