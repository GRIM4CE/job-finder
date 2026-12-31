import { describe, expect, test } from "vitest";
import {
  countPages,
  jobAddress,
  jobAddressFromForm,
  JOBS_PAGE_SIZE,
  listAddressFromForm,
  openResumeAddress,
  pageOffset,
  readPageNumber,
  replaceAddress,
  settlePage,
  viewAddress,
  withFullSize,
  withNotes,
} from "../page-number";

describe("readPageNumber", () => {
  test("reads a whole number above zero as itself", () => {
    expect(readPageNumber("2")).toBe(2);
    expect(readPageNumber("40")).toBe(40);
  });

  test.each([
    ["a missing value", undefined],
    ["empty text", ""],
    ["one given more than once", ["2", "3"]],
    ["zero", "0"],
    ["a negative number", "-2"],
    ["a fractional number", "2.5"],
    ["text", "abc"],
    ["a number with text after it", "2abc"],
  ])("reads %s as the first page", (_name, value) => {
    expect(readPageNumber(value)).toBe(1);
  });
});

describe("readPageNumber, a whole number too large to count", () => {
  test.each([
    ["one past the safe integers", "9007199254740992"],
    ["twenty digits", "99999999999999999999"],
    ["so long it reads as infinity", "9".repeat(400)],
  ])("reads %s as the largest safe integer", (_name, value) => {
    expect(readPageNumber(value)).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("settles to the last page, with an offset that is a safe integer", () => {
    const lastPage = 5;

    const page = settlePage(readPageNumber("99999999999999999999"), lastPage);

    expect(page).toBe(lastPage);
    expect(Number.isSafeInteger(pageOffset(page))).toBe(true);
  });
});

describe("countPages", () => {
  test.each([
    [0, 1],
    [1, 1],
    [20, 1],
    [21, 2],
    [100, 5],
    [101, 6],
  ])("makes %i jobs %i pages", (total, pages) => {
    expect(countPages(total)).toBe(pages);
  });
});

describe("settlePage", () => {
  test("keeps a page that exists", () => {
    expect(settlePage(3, 5)).toBe(3);
  });

  test("settles a page past the last one to the last", () => {
    expect(settlePage(9, 5)).toBe(5);
  });
});

describe("pageOffset", () => {
  test("skips the jobs of the pages before it", () => {
    expect(pageOffset(1)).toBe(0);
    expect(pageOffset(3)).toBe(2 * JOBS_PAGE_SIZE);
  });
});

describe("viewAddress", () => {
  test("leaves page out for the first page", () => {
    expect(viewAddress("saved")).toBe("/?view=saved");
    expect(viewAddress("saved", 1)).toBe("/?view=saved");
  });

  test("has page for a later page", () => {
    expect(viewAddress("saved", 2)).toBe("/?view=saved&page=2");
    expect(viewAddress("new", 3)).toBe("/?view=new&page=3");
  });
});

describe("the sort in an address", () => {
  test("is left out for the sort by date and kept for the sort by score", () => {
    expect(viewAddress("applied", 1, "date")).toBe("/?view=applied");
    expect(viewAddress("applied", 1, "score")).toBe(
      "/?view=applied&sort=score",
    );
    expect(viewAddress("applied", 2, "score")).toBe(
      "/?view=applied&page=2&sort=score",
    );
    expect(jobAddress(7, 2, "description", "score")).toBe(
      "/jobs/7?page=2&sort=score&tab=description",
    );
  });
});

describe("jobAddress", () => {
  test("leaves page out for the first page and has it for a later one", () => {
    expect(jobAddress(7)).toBe("/jobs/7");
    expect(jobAddress(7, 2)).toBe("/jobs/7?page=2");
  });

  test("leaves tab out for Overview and has it for another tab, after page", () => {
    expect(jobAddress(7, 1, "overview")).toBe("/jobs/7");
    expect(jobAddress(7, 1, "description")).toBe("/jobs/7?tab=description");
    expect(jobAddress(7, 2, "description")).toBe(
      "/jobs/7?page=2&tab=description",
    );
  });
});

describe("replaceAddress", () => {
  test("is the job's replace page, with nothing for the first page by date", () => {
    expect(replaceAddress(7)).toBe("/jobs/7/replace");
    expect(replaceAddress(7, 1, "date")).toBe("/jobs/7/replace");
  });

  test("keeps the list's page and sort", () => {
    expect(replaceAddress(7, 3, "score")).toBe(
      "/jobs/7/replace?page=3&sort=score",
    );
  });
});

describe("openResumeAddress", () => {
  test("is the Resume tab's address, with the resume alone", () => {
    expect(openResumeAddress(7)).toBe("/jobs/7?tab=resume&open=resume");
    expect(openResumeAddress(7, 2)).toBe(
      "/jobs/7?page=2&tab=resume&open=resume",
    );
  });
});

describe("withFullSize", () => {
  test("adds the full size to an address that has a query", () => {
    expect(withFullSize("/jobs/7?tab=resume&notes=on")).toBe(
      "/jobs/7?tab=resume&notes=on&size=full",
    );
  });
});

describe("the list a job was opened from", () => {
  test("is named in each of the job's addresses, before the page and the sort", () => {
    expect(jobAddress(7, 1, "overview", "date", "new")).toBe(
      "/jobs/7?view=new",
    );
    expect(jobAddress(7, 2, "description", "score", "low")).toBe(
      "/jobs/7?view=low&page=2&sort=score&tab=description",
    );
    expect(replaceAddress(7, 2, "score", "unverified")).toBe(
      "/jobs/7/replace?view=unverified&page=2&sort=score",
    );
    expect(openResumeAddress(7, 1, "date", "applied")).toBe(
      "/jobs/7?view=applied&tab=resume&open=resume",
    );
  });

  test("stays with the resume's notes on and at full size", () => {
    const address = jobAddress(7, 1, "resume", "date", "saved");

    expect(withFullSize(withNotes(address))).toBe(
      "/jobs/7?view=saved&tab=resume&notes=on&size=full",
    );
  });
});

function formOf(fields: Readonly<Record<string, string>>): FormData {
  const formData = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    formData.set(name, value);
  }
  return formData;
}

describe("jobAddressFromForm", () => {
  test("keeps the list the address named, its page, its sort and the tab", () => {
    const formData = formOf({
      view: "new",
      openedFrom: "new",
      page: "2",
      sort: "score",
    });

    expect(jobAddressFromForm(7, formData, "description")).toBe(
      "/jobs/7?view=new&page=2&sort=score&tab=description",
    );
  });

  test("adds no list to an address that named none", () => {
    const formData = formOf({ view: "low", openedFrom: "", page: "1" });

    expect(jobAddressFromForm(7, formData, "overview")).toBe("/jobs/7");
  });
});

describe("listAddressFromForm", () => {
  test("is the list the link back names, with its page and sort", () => {
    const formData = formOf({ view: "applied", page: "2", sort: "score" });

    expect(listAddressFromForm(formData)).toBe(
      "/?view=applied&page=2&sort=score",
    );
  });
});
