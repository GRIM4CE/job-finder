import { describe, expect, test } from "vitest";
import { JOB_TABS, jobTabsOf, readJobTab } from "../job-tabs";

describe("readJobTab", () => {
  test("reads a tab the job has", () => {
    expect(readJobTab("description", JOB_TABS)).toBe("description");
    expect(readJobTab("overview", JOB_TABS)).toBe("overview");
    expect(readJobTab("resume", JOB_TABS)).toBe("resume");
  });

  test("opens the Resume tab for its earlier name, application", () => {
    expect(readJobTab("application", JOB_TABS)).toBe("resume");
  });

  test.each([
    ["missing", undefined],
    ["unknown", "nonsense"],
    ["repeated", ["description", "description"]],
    ["in another case", "Description"],
    ["empty", ""],
  ])("reads a tab that is %s as Overview", (_name, value) => {
    expect(readJobTab(value, JOB_TABS)).toBe("overview");
  });

  test("reads a tab the job does not have as Overview", () => {
    expect(readJobTab("description", [])).toBe("overview");
    expect(readJobTab("application", ["overview", "description"])).toBe(
      "overview",
    );
  });
});

describe("jobTabsOf", () => {
  const SAVED_JOB = { id: 1 } as NonNullable<
    Parameters<typeof jobTabsOf>[0]["savedJob"]
  >;
  const READ = {
    read_status: "read",
    description: "Build things.",
    savedJob: SAVED_JOB,
  } as const;

  test("gives a saved job with a description all three tabs, Resume last", () => {
    expect(jobTabsOf(READ)).toEqual(["overview", "description", "resume"]);
  });

  test("leaves Resume out for a job that is not saved", () => {
    expect(jobTabsOf({ ...READ, savedJob: undefined })).toEqual([
      "overview",
      "description",
    ]);
  });

  test.each([
    ["no description", null],
    ["an empty description", ""],
    ["a description of spaces and line breaks", " \n\t\r\n "],
  ])("leaves Resume out for a saved job with %s", (_name, description) => {
    expect(jobTabsOf({ ...READ, description })).toEqual([
      "overview",
      "description",
    ]);
  });

  test.each(["missing", "waiting", null] as const)(
    "gives a job whose listing is %s no tabs",
    (readStatus) => {
      expect(jobTabsOf({ ...READ, read_status: readStatus })).toEqual([]);
      expect(
        jobTabsOf({ ...READ, read_status: readStatus, savedJob: undefined }),
      ).toEqual([]);
    },
  );
});
