import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { readBuiltInListing } from "../built-in-reader.ts";
import { FIXTURE_FOLDER } from "../fake-listing-client.ts";
import { pageWith, salaryOf, topLevelPageWith } from "./listing-pages.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const PAST = "2026-12-01T00:00:00+00:00";
const FUTURE = "2027-01-10T00:13:34+00:00";

function read(page: string) {
  return readBuiltInListing(page, NOW);
}

function readFixture(fileName: string) {
  return read(readFileSync(path.join(FIXTURE_FOLDER, fileName), "utf8"));
}

describe("the salary", () => {
  test("reads a yearly range as cents", () => {
    const details = read(
      pageWith({
        baseSalary: salaryOf("USD", {
          minValue: 120_000,
          maxValue: 150_000,
          unitText: "YEAR",
        }),
      }),
    );

    expect(details?.salary).toEqual({
      minimumCents: 12_000_000,
      maximumCents: 15_000_000,
      period: "year",
      currency: "USD",
    });
  });

  test("reads an hourly figure, which fills both ends and rounds to whole cents", () => {
    const details = read(
      pageWith({
        baseSalary: salaryOf("USD", { value: 62.505, unitText: "HOUR" }),
      }),
    );

    expect(details?.salary).toEqual({
      minimumCents: 6251,
      maximumCents: 6251,
      period: "hour",
      currency: "USD",
    });
  });

  test("gives no salary for a monthly figure", () => {
    const details = read(
      pageWith({
        baseSalary: salaryOf("USD", {
          minValue: 9000,
          maxValue: 11_000,
          unitText: "MONTH",
        }),
      }),
    );

    expect(details).toBeDefined();
    expect(details?.salary).toBeUndefined();
  });

  test("gives no salary when the page has none, or no number", () => {
    expect(read(pageWith({}))?.salary).toBeUndefined();
    expect(
      read(pageWith({ baseSalary: salaryOf("USD", { unitText: "YEAR" }) }))
        ?.salary,
    ).toBeUndefined();
    expect(
      read(
        pageWith({
          baseSalary: salaryOf("USD", { value: "a lot", unitText: "YEAR" }),
        }),
      )?.salary,
    ).toBeUndefined();
  });

  test.each([
    ["only minValue", { minValue: 120_000 }],
    ["only maxValue", { maxValue: 150_000 }],
    ["value with minValue", { value: 100_000, minValue: 90_000 }],
    ["value with maxValue", { value: 100_000, maxValue: 110_000 }],
    ["a minValue that is not a number", { minValue: "a", maxValue: 5 }],
  ])("gives no salary for %s", (_name, amounts) => {
    const details = read(
      pageWith({
        baseSalary: salaryOf("USD", { ...amounts, unitText: "YEAR" }),
      }),
    );

    expect(details).toBeDefined();
    expect(details?.salary).toBeUndefined();
  });

  test("reads minValue with maxValue even when a value is there too", () => {
    const details = read(
      pageWith({
        baseSalary: salaryOf("USD", {
          value: 1,
          minValue: 90_000,
          maxValue: 110_000,
          unitText: "YEAR",
        }),
      }),
    );

    expect(details?.salary).toMatchObject({
      minimumCents: 9_000_000,
      maximumCents: 11_000_000,
    });
  });

  test("gives no salary for a missing currency", () => {
    expect(
      read(
        pageWith({
          baseSalary: salaryOf("", { value: 50, unitText: "HOUR" }),
        }),
      )?.salary,
    ).toBeUndefined();
  });
});

describe("whether the listing is open", () => {
  test("is closed when validThrough is earlier than now, and when it is equal", () => {
    expect(read(pageWith({ validThrough: PAST }))?.isOpen).toBe(false);
    expect(read(pageWith({ validThrough: NOW.toISOString() }))?.isOpen).toBe(
      false,
    );
  });

  test("is open when validThrough is later than now", () => {
    expect(read(pageWith({ validThrough: FUTURE }))?.isOpen).toBe(true);
  });

  test("is unknown with no validThrough, or one that is not a date", () => {
    expect(read(pageWith({}))?.isOpen).toBeUndefined();
    expect(read(pageWith({ validThrough: "soon" }))?.isOpen).toBeUndefined();
  });
});

describe("the place", () => {
  test("joins remote, each place and the applicant countries with semicolons", () => {
    const details = read(
      pageWith({
        jobLocationType: "TELECOMMUTE",
        jobLocation: [
          {
            "@type": "Place",
            address: { "@type": "PostalAddress", addressCountry: "USA" },
          },
          {
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              addressCountry: "CAN",
              addressRegion: "Ontario",
            },
          },
        ],
        applicantLocationRequirements: [
          { "@type": "Country", name: "USA" },
          { "@type": "Country", name: "CAN" },
        ],
      }),
    );

    expect(details?.locationText).toBe(
      "Remote; USA; Ontario, CAN; Applicants in USA, CAN",
    );
  });

  test("reads one place and one country given as objects, with all three address parts", () => {
    const details = read(
      pageWith({
        jobLocation: {
          "@type": "Place",
          address: {
            "@type": "PostalAddress",
            addressLocality: "El Paso",
            addressRegion: "Texas",
            addressCountry: "USA",
          },
        },
        applicantLocationRequirements: { "@type": "Country", name: "USA" },
      }),
    );

    expect(details?.locationText).toBe(
      "El Paso, Texas, USA; Applicants in USA",
    );
  });

  test("takes the applicant names from each object's name and skips a bare string", () => {
    const details = read(
      pageWith({
        applicantLocationRequirements: [
          { "@type": "Country", name: "USA" },
          "CAN",
          { "@type": "Country" },
        ],
      }),
    );

    expect(details?.locationText).toBe("Applicants in USA");
    expect(
      read(pageWith({ applicantLocationRequirements: ["USA"] }))?.locationText,
    ).toBeUndefined();
  });

  test("is undefined when the page gives no part", () => {
    expect(read(pageWith({}))?.locationText).toBeUndefined();
    expect(
      read(
        pageWith({
          jobLocation: {
            "@type": "Place",
            address: { "@type": "PostalAddress" },
          },
        }),
      )?.locationText,
    ).toBeUndefined();
  });
});

describe("the industry", () => {
  test("joins a list with commas and takes a string as it is", () => {
    expect(
      read(pageWith({ industry: ["Software", "Logistics"] }))?.industry,
    ).toBe("Software, Logistics");
    expect(read(pageWith({ industry: "Logistics" }))?.industry).toBe(
      "Logistics",
    );
    expect(read(pageWith({}))?.industry).toBeUndefined();
  });
});

describe("the description", () => {
  test("is the description's HTML as plain text", () => {
    const details = read(
      pageWith({
        description:
          "<b>About the role</b><br>Build tools.<ul><li>TypeScript</li><li>Node</li></ul>",
      }),
    );

    expect(details?.description).toBe(
      "About the role\nBuild tools.\n- TypeScript\n- Node",
    );
  });
});

describe("finding the JobPosting", () => {
  test("reads one at the top level of a script", () => {
    const details = readBuiltInListing(
      topLevelPageWith({ industry: "Software" }),
      NOW,
    );

    expect(details?.industry).toBe("Software");
  });

  test("returns undefined for a page with no JobPosting", () => {
    expect(read("<html><body><h1>Nothing</h1></body></html>")).toBeUndefined();
    expect(
      read(
        `<script type="application/ld+json">{"@type":"BreadcrumbList"}</script>`,
      ),
    ).toBeUndefined();
    expect(
      read(`<script type="application/ld+json">{not json</script>`),
    ).toBeUndefined();
  });

  test("ignores a JobPosting that is not in an ld+json script", () => {
    expect(
      read(`<script type="application/json">{"@type":"JobPosting"}</script>`),
    ).toBeUndefined();
  });
});

describe("the hand-made Built In pages", () => {
  test("the first has remote, two places, applicants, a yearly range and two industries", () => {
    expect(readFixture("built-in-scheduling-intake.html")).toEqual({
      isOpen: true,
      locationText: "Remote; USA; Ontario, CAN; Applicants in USA, CAN",
      salary: {
        minimumCents: 12_000_000,
        maximumCents: 15_000_000,
        period: "year",
        currency: "USD",
      },
      description: [
        "About the role",
        "Bramble Health builds scheduling tools for clinics.",
        "- TypeScript & React",
        "- Design systems",
        "You will own the intake flow.",
        "The intake flow is the first thing a patient sees, so it has to be clear on a small phone and quick on an old computer at a front desk.",
        "You will sit with the people who answer calls from clinics, watch where they get stuck, and turn what you see into small changes that ship every week.",
        "The team writes short plans before building, reviews one another's work the same day, and keeps a shared list of rough edges to fix between larger pieces.",
        "We care about plain words on screens, forms that forgive mistakes, and releases that nobody has to stay late for.",
        "You will also help newer teammates learn how the pieces fit together.",
      ].join("\n"),
      industry: "Healthtech, Software",
      postedAt: new Date("2026-12-11T09:00:00.000Z"),
      title: "Senior Frontend Engineer, Scheduling & Intake",
      company: "Bramble Health",
    });
  });

  test("the second has one place, no salary and one industry", () => {
    const details = readFixture("built-in-clinical-tools.html");

    expect(details?.locationText).toBe(
      "Remote; El Paso, Texas, USA; Applicants in USA",
    );
    expect(details?.salary).toBeUndefined();
    expect(details?.industry).toBe("Healthtech");
  });

  test("the third has an hourly figure and an industry that is a string", () => {
    const details = readFixture("built-in-product-engineer.html");

    expect(details?.salary).toEqual({
      minimumCents: 6500,
      maximumCents: 6500,
      period: "hour",
      currency: "USD",
    });
    expect(details?.industry).toBe("Logistics");
  });

  test("a page with no JobPosting, the LinkedIn sign-in wall, gives undefined", () => {
    expect(readFixture("linkedin-sign-in-wall.html")).toBeUndefined();
  });
});

describe("the title and the company", () => {
  test.each([
    [
      "built-in-scheduling-intake.html",
      "Senior Frontend Engineer, Scheduling & Intake",
      "Bramble Health",
    ],
    [
      "built-in-clinical-tools.html",
      "Senior Frontend Engineer, Clinical Tools",
      "Bramble Health",
    ],
    ["built-in-product-engineer.html", "Product Engineer", "Harbor & Finch"],
    [
      "built-in-closed-billing.html",
      "Staff Platform Engineer, Billing",
      "Larch Ledger",
    ],
    ["built-in-two-lines.html", "Frontend Developer", "Wrenfield Digital"],
  ])("are read from %s", (fileName, title, company) => {
    expect(readFixture(fileName)).toMatchObject({ title, company });
  });

  test("are left out when the job data has neither", () => {
    const details = read(pageWith({ title: " ", hiringOrganization: {} }));

    expect(details?.title).toBeUndefined();
    expect(details?.company).toBeUndefined();
  });
});

describe("the posted time", () => {
  test("is the age the page shows, before the structured date", () => {
    const page = pageWith({ datePosted: "2026-12-11" }).replace(
      "<h1>A job</h1>",
      "<h1>A job</h1><div><i></i> <span>Posted 15 Hours Ago</span></div>",
    );

    expect(read(page)?.postedAt).toEqual(new Date("2026-12-10T21:00:00.000Z"));
  });

  test("is the structured date when the page shows no age", () => {
    expect(read(pageWith({ datePosted: "2026-12-09" }))?.postedAt).toEqual(
      new Date("2026-12-09T23:59:59.999Z"),
    );
  });

  test("is left out when the page gives neither", () => {
    expect(read(pageWith({}))?.postedAt).toBeUndefined();
  });
});
