import { describe, expect, test } from "vitest";
import { readerNameFor, readListing } from "../read-listing.ts";
import { linkedinPageWith } from "./linkedin-pages.ts";
import { pageWith } from "./listing-pages.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const PAGE = pageWith({
  industry: "Software",
  validThrough: "2027-01-10T00:00:00Z",
});

describe("readListing", () => {
  test("reads a builtin.com page with the Built In reader, with the now it is given", () => {
    const address = "https://builtin.com/job/a/1";

    expect(readListing(address, PAGE, NOW)).toMatchObject({
      industry: "Software",
      isOpen: true,
    });
    expect(readListing(address, PAGE, new Date("2027-02-01"))).toMatchObject({
      isOpen: false,
    });
    expect(readerNameFor(address)).toBe("built_in");
  });

  test("defaults now to the clock", () => {
    const longPast = pageWith({ validThrough: "2001-01-01T00:00:00Z" });
    const longFuture = pageWith({ validThrough: "2999-01-01T00:00:00Z" });

    expect(readListing("https://builtin.com/job/a/1", longPast)).toMatchObject({
      isOpen: false,
    });
    expect(
      readListing("https://builtin.com/job/a/1", longFuture),
    ).toMatchObject({ isOpen: true });
  });

  test("returns undefined for a host with no reader, and for a text that is no address", () => {
    expect(
      readListing("https://jobs.example.test/view/1/", PAGE, NOW),
    ).toBeUndefined();
    expect(readListing("https://notbuiltin.com/a", PAGE, NOW)).toBeUndefined();
    expect(
      readListing("https://www.builtin.com/job/a/1", PAGE, NOW),
    ).toBeUndefined();
    expect(readerNameFor("https://www.builtin.com/job/a/1")).toBeUndefined();
    expect(readListing("not an address", PAGE, NOW)).toBeUndefined();
    expect(readerNameFor("https://jobs.example.test/view/1/")).toBeUndefined();
  });

  test("reads a www.linkedin.com page with the LinkedIn reader", () => {
    const address = "https://www.linkedin.com/jobs/view/9000000001/";
    const page = linkedinPageWith({ description: "<p>Words</p>" });

    expect(readListing(address, page, NOW)).toMatchObject({
      isOpen: true,
      description: "Words",
    });
    expect(readListing(address, page, new Date("2100-01-01"))).toEqual(
      readListing(address, page, NOW),
    );
    expect(readerNameFor(address)).toBe("linkedin");
  });

  test("picks the LinkedIn reader by the host alone, exactly", () => {
    const page = linkedinPageWith();

    for (const address of [
      "https://linkedin.com/jobs/view/1/",
      "https://uk.linkedin.com/jobs/view/1/",
      "https://www.linkedin.com.example.test/jobs/view/1/",
      "https://notwww.linkedin.com/jobs/view/1/",
      "https://example.test/www.linkedin.com/jobs/view/1/",
    ]) {
      expect(readListing(address, page, NOW)).toBeUndefined();
      expect(readerNameFor(address)).toBeUndefined();
    }
    expect(readerNameFor("http://WWW.LINKEDIN.COM/jobs/view/1/")).toBe(
      "linkedin",
    );
  });

  test("keeps the readers apart: LinkedIn's page is no Built In page and the reverse", () => {
    expect(
      readListing("https://builtin.com/job/a/1", linkedinPageWith(), NOW),
    ).toBeUndefined();
    expect(
      readListing("https://www.linkedin.com/jobs/view/1/", PAGE, NOW),
    ).toBeUndefined();
  });

  test("returns undefined for a Built In page with no JobPosting", () => {
    expect(
      readListing("https://builtin.com/job/a/1", "<html></html>", NOW),
    ).toBeUndefined();
  });
});
