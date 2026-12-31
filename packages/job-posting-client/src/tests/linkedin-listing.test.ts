import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { FIXTURE_FOLDER } from "../fake-listing-client.ts";
import { readLinkedinListing } from "../linkedin-listing.ts";
import {
  criteriaItemOf,
  linkedinPageWith,
  payBlockOf,
} from "./linkedin-pages.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

function readFixture(fileName: string) {
  return readLinkedinListing(
    readFileSync(path.join(FIXTURE_FOLDER, fileName), "utf8"),
    NOW,
  );
}

describe("a listing page in the live structure", () => {
  test("gives the place, description, industry, pay block salary and an open listing", () => {
    expect(readFixture("linkedin-design-engineer.html")).toEqual({
      isOpen: true,
      locationText: "United States",
      salary: {
        minimumCents: 14_000_000,
        maximumCents: 24_000_000,
        period: "year",
        currency: "USD",
      },
      description: [
        "About the role",
        "",
        "Northwind Labs builds tools for ferry schedules. You will own the design system.",
        "",
        "- Build accessible components",
        "- Work with designers & engineers",
        "The people who use these tools plan crossings, post changes when the weather turns and answer riders who are waiting at the dock.",
        "You will sit between design and engineering, shaping each new piece in code early, trying it with a few crews and then tidying it for everyone else to use.",
        "The team is small, writes short plans, reviews work the same day and releases when a change is ready rather than on a fixed date.",
        "We care about screens that stay readable in bright sun, words a tired person understands at once and pages that load on a weak signal.",
        "You will also help newer teammates learn how the shared pieces fit together.",
      ].join("\n"),
      industry: "Software Development",
      postedAt: new Date("2026-12-11T10:00:00.000Z"),
      title: "Design Engineer, Design Systems",
      company: "Northwind Labs",
    });
  });

  test("reads the other fixture pages", () => {
    expect(readFixture("linkedin-hourly-contract.html")?.salary).toEqual({
      minimumCents: 4500,
      maximumCents: 6000,
      period: "hour",
      currency: "USD",
    });
    expect(readFixture("linkedin-product-engineer.html")).toMatchObject({
      industry: "Freight and Package Transportation",
      salary: {
        minimumCents: 9_550_000,
        maximumCents: 14_920_000,
        period: "year",
      },
    });
    expect(readFixture("linkedin-senior-frontend.html")?.salary).toEqual({
      minimumCents: 14_000_000,
      maximumCents: 24_000_000,
      period: "year",
      currency: "USD",
    });
  });

  test("reads no salary from a page whose only pay is in the similar jobs cards", () => {
    expect(readFixture("linkedin-no-salary.html")?.salary).toBeUndefined();
  });

  test("counts a page with its top card as open", () => {
    expect(readLinkedinListing(linkedinPageWith())?.isOpen).toBe(true);
  });
});

describe("a page that is no listing", () => {
  test("gives undefined for the sign-in wall and for an empty page", () => {
    expect(readFixture("linkedin-sign-in-wall.html")).toBeUndefined();
    expect(readLinkedinListing("")).toBeUndefined();
    expect(readLinkedinListing("<html></html>")).toBeUndefined();
  });

  test("gives undefined when the title class is only part of another class", () => {
    const html =
      '<h1 class="top-card-layout__title-extra">A</h1><h1 class="not-top-card-layout__title">B</h1>';

    expect(readLinkedinListing(html)).toBeUndefined();
  });

  test("finds the title on an element that is not an h1 and among other classes", () => {
    const html = '<div class="a  top-card-layout__title b">Job</div>';

    expect(readLinkedinListing(html)).toMatchObject({ isOpen: true });
  });
});

describe("the title and the company", () => {
  test.each([
    [
      "linkedin-design-engineer.html",
      "Design Engineer, Design Systems",
      "Northwind Labs",
    ],
    ["linkedin-hourly-contract.html", "Design Engineer", "Lumen Staffing"],
    ["linkedin-product-engineer.html", "Product Engineer", "Harbor & Finch"],
    [
      "linkedin-senior-frontend.html",
      "Senior Frontend Engineer / Design Engineer",
      "Copperline",
    ],
    ["linkedin-no-salary.html", "Systems Engineer", "Tallgrass Analytics"],
    [
      "linkedin-no-description.html",
      "Accessibility Engineer",
      "Tidewater Tools",
    ],
  ])("are read from the top card of %s", (fileName, title, company) => {
    expect(readFixture(fileName)).toMatchObject({ title, company });
  });

  test("leave the company out when the top card names none", () => {
    expect(readLinkedinListing(linkedinPageWith())?.company).toBeUndefined();
  });

  test("leave no description on the fixture that has none", () => {
    const details = readFixture("linkedin-no-description.html");

    expect(details).toBeDefined();
    expect(details?.description).toBeUndefined();
  });
});

describe("the place", () => {
  test("is the first bullet span that is not the applicant count, trimmed", () => {
    const topCard = `<span class="topcard__flavor--bullet num-applicants__caption">Over 200 applicants</span>
      <span class="topcard__flavor topcard__flavor--bullet">
        Seattle, Washington, United States
      </span>
      <span class="topcard__flavor--bullet">Somewhere else</span>`;

    expect(readLinkedinListing(linkedinPageWith({ topCard }))).toMatchObject({
      locationText: "Seattle, Washington, United States",
    });
  });

  test("is undefined when only the applicant count has the class", () => {
    const topCard =
      '<span class="topcard__flavor--bullet num-applicants__caption">Be among the first 25 applicants</span>';

    expect(
      readLinkedinListing(linkedinPageWith({ topCard }))?.locationText,
    ).toBeUndefined();
  });

  test("is undefined with no bullet span, with a bullet that is no span, and with a class that only contains the name", () => {
    for (const topCard of [
      "",
      '<div class="topcard__flavor--bullet">Elsewhere</div>',
      '<span class="topcard__flavor--bullet-extra">Elsewhere</span>',
      '<span class="topcard__flavor--bullet">   </span>',
    ]) {
      expect(
        readLinkedinListing(linkedinPageWith({ topCard }))?.locationText,
      ).toBeUndefined();
    }
  });
});

describe("the description", () => {
  test("is the markup inside description__text, made plain text", () => {
    const description =
      "<p>First &amp; second.</p><ul><li>One</li><li>Two</li></ul>";

    expect(
      readLinkedinListing(linkedinPageWith({ description }))?.description,
    ).toBe("First & second.\n- One\n- Two");
  });

  test("is undefined when the markup is empty or lies outside description__text", () => {
    const outside =
      '<h1 class="top-card-layout__title">A</h1><div class="show-more-less-html__markup">Outside</div>';

    expect(
      readLinkedinListing(linkedinPageWith({ description: "  " }))?.description,
    ).toBeUndefined();
    expect(readLinkedinListing(outside)?.description).toBeUndefined();
  });

  test("ignores a script in the markup", () => {
    const description = "<p>Words</p><script>var secret = 1;</script>";

    expect(
      readLinkedinListing(linkedinPageWith({ description }))?.description,
    ).toBe("Words");
  });
});

describe("the industry", () => {
  test("is the text of the Industries item, trimmed, whatever its position", () => {
    const criteria = [
      criteriaItemOf("Seniority level", "Mid-Senior level"),
      criteriaItemOf("Industries", "\n  Software Development\n "),
      criteriaItemOf("Employment type", "Full-time"),
    ].join("");

    expect(readLinkedinListing(linkedinPageWith({ criteria }))?.industry).toBe(
      "Software Development",
    );
  });

  test("is undefined without an Industries item, and with one that has no value", () => {
    const other = criteriaItemOf("Employment type", "Full-time");
    const empty = criteriaItemOf("Industries", " ");

    expect(
      readLinkedinListing(linkedinPageWith({ criteria: other }))?.industry,
    ).toBeUndefined();
    expect(
      readLinkedinListing(linkedinPageWith({ criteria: empty }))?.industry,
    ).toBeUndefined();
    expect(readLinkedinListing(linkedinPageWith())?.industry).toBeUndefined();
  });

  test("is not read from an item without the criteria item class", () => {
    const criteria =
      '<li class="description__job-criteria-item-extra"><h3 class="description__job-criteria-subheader">Industries</h3><span class="description__job-criteria-text">Wrong</span></li>';

    expect(
      readLinkedinListing(linkedinPageWith({ criteria }))?.industry,
    ).toBeUndefined();
  });
});

describe("the salary source", () => {
  test("reads the pay block, and never the description beside it", () => {
    const page = linkedinPageWith({
      payBlock: payBlockOf("$45.00/hr - $60.00/hr"),
      description: "<p>$140K-$240K</p>",
    });

    expect(readLinkedinListing(page)?.salary).toMatchObject({
      minimumCents: 4500,
      period: "hour",
    });
  });

  test("gives no salary for a pay block it cannot read, and does not fall back to the description", () => {
    for (const salary of [
      "$9,000/mo - $11,000/mo",
      "€90.000/yr",
      "$50/yr - $20/hr",
      "",
    ]) {
      const page = linkedinPageWith({
        payBlock: payBlockOf(salary),
        description: "<p>$140K-$240K</p>",
      });

      expect(readLinkedinListing(page)?.salary).toBeUndefined();
    }
  });

  test("reads the description when the page has no pay block, and never the similar jobs", () => {
    const withRange = linkedinPageWith({
      description: "<p>Pay: $60 - $75 per hour</p>",
    });
    const withoutRange = linkedinPageWith({ description: "<p>No pay.</p>" });

    expect(readLinkedinListing(withRange)?.salary).toEqual({
      minimumCents: 6000,
      maximumCents: 7500,
      period: "hour",
      currency: "USD",
    });
    expect(readLinkedinListing(withoutRange)?.salary).toBeUndefined();
  });

  test("never reads a salary written outside the pay block and the description", () => {
    const page = linkedinPageWith({
      topCard:
        '<span class="topcard__flavor--bullet">$100K-$200K, United States</span>',
      criteria: criteriaItemOf("Industries", "Software $100K-$200K"),
      description: "<p>No pay.</p>",
      similarJobs:
        '<div class="main-job-card__salary-info">$1,000 - $2,000/hr</div><p>$300K-$400K</p>',
    });

    expect(readLinkedinListing(page)?.salary).toBeUndefined();
  });

  test("does not take a section whose class only contains compensation for the pay block", () => {
    const payBlock =
      '<section class="compensation-extra"><div class="compensation__salary">$1.00/yr</div></section>';
    const page = linkedinPageWith({
      payBlock,
      description: "<p>$60 - $75 per hour</p>",
    });

    expect(readLinkedinListing(page)?.salary).toMatchObject({
      minimumCents: 6000,
      period: "hour",
    });
  });
});

describe("the posted time", () => {
  test("is the age in the top card", () => {
    const topCard = `<span class="posted-time-ago__text topcard__flavor--metadata">

      Reposted 5 hours ago
    </span>`;

    expect(
      readLinkedinListing(linkedinPageWith({ topCard }), NOW)?.postedAt,
    ).toEqual(new Date("2026-12-11T07:00:00.000Z"));
  });

  test("is left out when the top card gives none", () => {
    expect(
      readLinkedinListing(linkedinPageWith(), NOW)?.postedAt,
    ).toBeUndefined();
  });
});
