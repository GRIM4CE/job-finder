import { describe, expect, test } from "vitest";
import {
  isNewList,
  JOBS_SECTIONS,
  JOBS_VIEWS,
  readJobLists,
  readJobsView,
  sectionOfView,
  shownSections,
  statusName,
  viewName,
  viewOfJob,
  viewOfStatus,
} from "../jobs-views";

describe("readJobsView", () => {
  test.each(JOBS_VIEWS)("reads %s as itself", (view) => {
    expect(readJobsView(view)).toBe(view);
  });

  test.each([
    ["a missing value", undefined],
    ["an unknown one", "archive"],
    ["empty text", ""],
    ["a different case", "Saved"],
    ["one given more than once", ["saved", "applied"]],
  ])("reads %s as new", (_name, value) => {
    expect(readJobsView(value)).toBe("new");
  });
});

describe("readJobLists", () => {
  test.each(JOBS_VIEWS)("returns to %s, the list the job came from", (view) => {
    expect(readJobLists(view, "saved")).toEqual({ openedFrom: view, view });
  });

  test.each([
    ["a missing view", undefined],
    ["an unknown one", "archive"],
    ["empty text", ""],
    ["one given more than once", ["new", "applied"]],
  ])("returns to the list the job is in for %s", (_name, value) => {
    expect(readJobLists(value, "saved")).toEqual({
      openedFrom: undefined,
      view: "saved",
    });
  });
});

describe("JOBS_VIEWS", () => {
  test("lists the nine views in order, with new first, unverified second and low scores last", () => {
    expect(JOBS_VIEWS).toEqual([
      "new",
      "unverified",
      "saved",
      "reviewing",
      "applied",
      "interviewing",
      "offer",
      "closed",
      "low",
    ]);
  });
});

describe("statusName", () => {
  test.each([
    ["applied", "Applied"],
    ["interviewing", "Interviewing"],
    ["withdrawn", "Withdrawn"],
    ["no_response", "No response"],
    ["dismissed", "Dismissed"],
    ["unverified", "Unverified"],
    ["closed", "Closed"],
  ] as const)("names %s as %s", (word, name) => {
    expect(statusName(word)).toBe(name);
  });
});

describe("viewName", () => {
  test("names the low view Low scores, the new view Search, and the others by their own word", () => {
    expect(viewName("low")).toBe("Low scores");
    expect(viewName("new")).toBe("Search");
    expect(viewName("closed")).toBe("Closed");
  });
});

describe("viewOfStatus", () => {
  test.each([
    ["saved", "saved"],
    ["reviewing", "reviewing"],
    ["applied", "applied"],
    ["interviewing", "interviewing"],
    ["offer", "offer"],
    ["accepted", "closed"],
    ["rejected", "closed"],
    ["withdrawn", "closed"],
    ["no_response", "closed"],
  ] as const)("puts %s in the %s view", (status, view) => {
    expect(viewOfStatus(status)).toBe(view);
  });

  test("puts a dismissed job in no view", () => {
    expect(viewOfStatus("dismissed")).toBeUndefined();
  });
});

describe("viewOfJob", () => {
  const savedJob = (status: "saved" | "rejected" | "dismissed") => ({
    id: 1,
    posting_id: 1,
    status,
    closed_from: null,
    origin: "app" as const,
    saved_at: "2026-12-10T00:00:00.000Z",
    updated_at: "2026-12-10T00:00:00.000Z",
    never_show_at: null,
  });
  const read = { read_status: "read", last_error: null } as const;
  const failed = { read_status: "waiting", last_error: "Refused." } as const;

  test.each([
    ["no score", null, "new"],
    ["a score of 60", 60, "new"],
    ["a score of 59", 59, "low"],
    ["a score of 54", 54, "low"],
    ["a score of 95", 95, "new"],
  ] as const)(
    "puts a job that is not saved with %s in %s",
    (_name, worth, view) => {
      expect(
        viewOfJob({ ...read, savedJob: undefined, worth_applying: worth }),
      ).toBe(view);
    },
  );

  test("puts a saved job in the view of its status, whatever its score", () => {
    expect(
      viewOfJob({ ...read, savedJob: savedJob("saved"), worth_applying: 40 }),
    ).toBe("saved");
    expect(
      viewOfJob({
        ...read,
        savedJob: savedJob("rejected"),
        worth_applying: 90,
      }),
    ).toBe("closed");
  });

  test("puts a dismissed job in no view", () => {
    expect(
      viewOfJob({
        ...read,
        savedJob: savedJob("dismissed"),
        worth_applying: 90,
      }),
    ).toBeUndefined();
  });

  test.each([
    ["a failed try", failed],
    ["no more tries", { read_status: "missing", last_error: "Gone." }],
  ] as const)(
    "puts an unread job with %s that is not saved in unverified",
    (_name, listing) => {
      expect(
        viewOfJob({ ...listing, savedJob: undefined, worth_applying: null }),
      ).toBe("unverified");
    },
  );

  test("puts an unread job that is saved in the view of its status, and one never tried in new", () => {
    expect(
      viewOfJob({
        ...failed,
        savedJob: savedJob("saved"),
        worth_applying: null,
      }),
    ).toBe("saved");
    expect(
      viewOfJob({
        read_status: "waiting",
        last_error: null,
        savedJob: undefined,
        worth_applying: null,
      }),
    ).toBe("new");
  });
});

describe("JOBS_SECTIONS", () => {
  test("lists the seven sections, Search first and Closed last", () => {
    expect(JOBS_SECTIONS).toEqual([
      "new",
      "saved",
      "reviewing",
      "applied",
      "interviewing",
      "offer",
      "closed",
    ]);
  });
});

describe("sectionOfView", () => {
  test.each(["new", "unverified", "low"] as const)("puts %s in new", (view) => {
    expect(sectionOfView(view)).toBe("new");
  });

  test.each([
    "saved",
    "reviewing",
    "applied",
    "interviewing",
    "offer",
    "closed",
  ] as const)("keeps %s as itself", (view) => {
    expect(sectionOfView(view)).toBe(view);
  });
});

const NO_JOBS = {
  new: 0,
  saved: 0,
  reviewing: 0,
  applied: 0,
  interviewing: 0,
  offer: 0,
  closed: 0,
};

describe("shownSections", () => {
  test("returns Search alone for all counts at 0 and no open section", () => {
    expect(shownSections(NO_JOBS)).toEqual(["new"]);
  });

  test("adds a section that has a count", () => {
    expect(shownSections({ ...NO_JOBS, offer: 2 })).toEqual(["new", "offer"]);
  });

  test("adds the open section at 0, and only that one", () => {
    expect(shownSections(NO_JOBS, "reviewing")).toEqual(["new", "reviewing"]);
    expect(shownSections(NO_JOBS, "closed")).toEqual(["new", "closed"]);
  });

  test("lists Search once when it is open or has a count", () => {
    expect(shownSections({ ...NO_JOBS, new: 3 }, "new")).toEqual(["new"]);
  });

  test("keeps the order Search, Saved, Reviewing, Applied, Interviewing, Offer, Closed", () => {
    const everyCount = {
      new: 1,
      saved: 1,
      reviewing: 1,
      applied: 1,
      interviewing: 1,
      offer: 1,
      closed: 1,
    };
    expect(shownSections(everyCount)).toEqual([
      "new",
      "saved",
      "reviewing",
      "applied",
      "interviewing",
      "offer",
      "closed",
    ]);
    expect(
      shownSections({ ...NO_JOBS, closed: 1, applied: 1, saved: 1 }, "offer"),
    ).toEqual(["new", "saved", "applied", "offer", "closed"]);
  });
});

describe("isNewList", () => {
  test("is true for the three lists of Search and false for the rest", () => {
    expect(
      ["new", "unverified", "low", "saved", "closed", ""].map(isNewList),
    ).toEqual([true, true, true, false, false, false]);
  });
});
