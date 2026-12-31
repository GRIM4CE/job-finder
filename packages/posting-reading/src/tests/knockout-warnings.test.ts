import type { Knockout } from "@job-finder/database/deep-read-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, test } from "vitest";
import {
  isDegreeAskMet,
  knockoutTextOf,
  knockoutWarningsOf,
  type OwnerFacts,
  ownerFactsOf,
} from "../knockout-warnings.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const FACTS: OwnerFacts = {
  yearsOfExperience: 8,
  degreeAreas: ["Marine biology"],
};
const NO_FACTS: OwnerFacts = {
  yearsOfExperience: undefined,
  degreeAreas: undefined,
};

function other(asked: string, quote = `${asked} is a must.`): Knockout {
  return { kind: "other", asked, minimumYears: null, quote };
}

function years(minimumYears: number | null, asked = "experience"): Knockout {
  return { kind: "years", asked, minimumYears, quote: `We ask for ${asked}.` };
}

function degree(asked: string, quote = `${asked}.`): Knockout {
  return { kind: "degree", asked, minimumYears: null, quote };
}

function warningsOf(knockouts: readonly Knockout[], facts = FACTS) {
  return knockoutWarningsOf(knockouts, undefined, facts);
}

function textsOf(knockouts: readonly Knockout[], facts = FACTS) {
  const { warnings, settled } = warningsOf(knockouts, facts);
  return {
    warnings: warnings.map((warning) => warning.text),
    met: settled.map(knockoutTextOf),
  };
}

function bankOf(
  startDates: readonly (string | undefined)[],
  education: ResumeBank["education"] = [],
): ResumeBank {
  return {
    version: "1.0.0",
    modifiedAt: "2026-11-02",
    location: { city: "Springfield", region: "IL", countryCode: "US" },
    work: startDates.map((startDate, index) => ({
      id: `job-${String(index)}`,
      name: "Northwind Labs",
      position: "Engineer",
      startDate,
      isOneLine: false,
      bullets: [],
    })),
    projects: [],
    summaries: [],
    skills: [],
    education,
  };
}

function school(
  studyType: string,
  area: string,
): ResumeBank["education"][number] {
  return { institution: "Lakeside College", area, studyType, location: "" };
}

describe("knockoutWarningsOf, the other conditions", () => {
  test.each([
    ["an approval by an authority", "approval by an authority"],
    ["a legal status", "a registered status"],
    [
      "a posting's word that it arranges no approval",
      "an approval the employer will not arrange",
    ],
    ["a license", "harbor pilot license"],
  ])("warns for %s, with its own text and quote", (_name, asked) => {
    const quote = `You need ${asked} before you start.`;

    expect(warningsOf([other(asked, quote)])).toEqual({
      warnings: [
        {
          kind: "other",
          text: knockoutTextOf(other(asked)),
          quote,
        },
      ],
      settled: [],
    });
  });

  test("gives two warnings for two conditions from one sentence", () => {
    const quote = "A harbor pilot license and a registered status are a must.";

    expect(
      warningsOf([
        other("harbor pilot license", quote),
        other("registered status", quote),
      ]).warnings,
    ).toEqual([
      { kind: "other", text: "Harbor pilot license", quote },
      { kind: "other", text: "Registered status", quote },
    ]);
  });

  test("keeps the order of the read", () => {
    expect(
      textsOf([
        other("harbor pilot license"),
        years(10),
        other("registered status"),
        degree("Nursing degree"),
      ]).warnings,
    ).toEqual([
      "Harbor pilot license",
      "10+ years",
      "Registered status",
      "Nursing degree",
    ]);
  });
});

describe("knockoutWarningsOf, years", () => {
  test("warns for more years than the owner has", () => {
    expect(textsOf([years(9)])).toEqual({ warnings: ["9+ years"], met: [] });
  });

  test.each([8, 7])("meets %i years, at or under the owner's", (count) => {
    expect(textsOf([years(count)])).toEqual({
      warnings: [],
      met: [`${String(count)}+ years`],
    });
  });

  test("warns when the owner's years are not known", () => {
    expect(textsOf([years(1)], NO_FACTS)).toEqual({
      warnings: ["1+ years"],
      met: [],
    });
  });

  test("counts the highest of several, and neither shows nor meets the rest", () => {
    expect(textsOf([years(2), years(12), years(5)])).toEqual({
      warnings: ["12+ years"],
      met: [],
    });
    expect(textsOf([years(2), years(6)])).toEqual({
      warnings: [],
      met: ["6+ years"],
    });
  });

  test("counts an item with no number as higher than any", () => {
    expect(textsOf([years(3), years(null, "many years at sea")])).toEqual({
      warnings: ["Many years at sea"],
      met: [],
    });
  });
});

describe("knockoutWarningsOf, a degree", () => {
  test.each([
    ["in one of the bank's areas", degree("Marine Biology degree")],
    [
      "in one of the areas that only the quote names",
      degree("Degree", "A degree in marine biology is required."),
    ],
    ["that names no field", degree("Bachelor's degree required")],
    ["with a dotted short name and no field", degree("B.S. degree")],
    [
      "of any field",
      degree("A degree in any field", "A degree in any field is required."),
    ],
    [
      "above a bachelor's that names a bachelor's too",
      degree("BS or MS in marine biology"),
    ],
  ])("meets a degree %s", (_name, knockout) => {
    expect(textsOf([knockout])).toEqual({
      warnings: [],
      met: [knockout.asked],
    });
  });

  test.each([
    ["in another field", degree("Nursing degree")],
    [
      "in another field that only the quote names",
      degree(
        "Bachelor's degree",
        "A Bachelor's degree in nursing is required.",
      ),
    ],
    ["called a Masters", degree("Masters degree")],
    ["called a doctorate", degree("A doctorate")],
    ["called a graduate degree", degree("Graduate degree")],
    ["written as MSc", degree("MSc in marine biology")],
    ["written as Ph.D.", degree("Degree", "A Ph.D. is required.")],
  ])("warns for a degree %s", (_name, knockout) => {
    expect(textsOf([knockout])).toEqual({
      warnings: [knockout.asked],
      met: [],
    });
  });

  test("warns for any degree when the owner has none that counts", () => {
    expect(textsOf([degree("Bachelor's degree required")], NO_FACTS)).toEqual({
      warnings: ["Bachelor's degree required"],
      met: [],
    });
  });

  test("warns once, for the first that is not met", () => {
    expect(
      textsOf([
        degree("Marine biology degree"),
        degree("Nursing degree"),
        degree("Law degree"),
      ]),
    ).toEqual({ warnings: ["Nursing degree"], met: [] });
  });

  test("lists the first as met when all are", () => {
    expect(
      textsOf([degree("Bachelor's degree"), degree("Marine biology degree")]),
    ).toEqual({ warnings: [], met: ["Bachelor's degree"] });
  });

  test("gives no degree warning with no degree item", () => {
    expect(warningsOf([years(3)], NO_FACTS).warnings).toEqual([
      { kind: "years", text: "3+ years", quote: "We ask for experience." },
    ]);
    expect(warningsOf([], NO_FACTS)).toEqual({ warnings: [], settled: [] });
  });
});

describe("knockoutTextOf", () => {
  test("writes a number of years, and what was asked with a capital for the rest", () => {
    expect(knockoutTextOf(years(10, "ten years"))).toBe("10+ years");
    expect(knockoutTextOf(years(null, "several years"))).toBe("Several years");
    expect(knockoutTextOf(degree("nursing degree"))).toBe("Nursing degree");
    expect(knockoutTextOf(other("harbor pilot license"))).toBe(
      "Harbor pilot license",
    );
  });
});

describe("ownerFactsOf, years", () => {
  test.each([
    ["a year", "2019", 7],
    ["a year and month", "2019-12", 7],
    ["a full date", "2016-12-11", 10],
    ["a full date whose day is still to come", "2016-12-12", 9],
    ["a start after today", "2027-03", 0],
  ])("counts whole years from %s", (_name, startDate, expected) => {
    expect(ownerFactsOf(bankOf([startDate]), NOW).yearsOfExperience).toBe(
      expected,
    );
  });

  test("counts from the earliest dated job, passing over one with no date or an unreadable one", () => {
    const bank = bankOf([
      "2022-03",
      undefined,
      "spring 2001",
      "2003-02-30",
      "2015-06",
    ]);

    expect(ownerFactsOf(bank, NOW).yearsOfExperience).toBe(11);
  });

  test("gives no years with no dated job", () => {
    expect(
      ownerFactsOf(bankOf([undefined]), NOW).yearsOfExperience,
    ).toBeUndefined();
  });
});

describe("ownerFactsOf, degree areas", () => {
  test("gives the areas of the degrees of a bachelor's or above", () => {
    const bank = bankOf(
      [],
      [
        school("Associate of Science", "Welding"),
        school("Bachelor of Arts", "History"),
        school("B.Sc.", "Marine biology"),
        school("Master of Fine Arts", "Sculpture"),
        school("Certificate", "Sailing"),
      ],
    );

    expect(ownerFactsOf(bank, NOW).degreeAreas).toEqual([
      "History",
      "Marine biology",
      "Sculpture",
    ]);
  });

  test.each([
    ["no education", []],
    ["none that is a bachelor's or above", [school("Diploma", "Welding")]],
  ])("gives none with %s", (_name, education) => {
    expect(
      ownerFactsOf(bankOf([], education), NOW).degreeAreas,
    ).toBeUndefined();
  });

  test("gives no facts with no bank", () => {
    expect(ownerFactsOf(undefined, NOW)).toEqual(NO_FACTS);
  });
});

describe("isDegreeAskMet", () => {
  const FACTS = { degreeAreas: ["Design"], yearsOfExperience: undefined };

  test.each([
    ["Bachelor's degree"],
    ["Bachelor's degree or equivalent experience"],
    ["BS degree preferred"],
    ["Degree in Design or Computer Science"],
    ["A Bachelor's degree is a plus"],
    ["A degree in preferred any field"],
    ["Bachelor's Degree Or Equivalent practical experience in Nursing"],
  ])("is true for %j with a degree in Design", (quote) => {
    expect(isDegreeAskMet([quote], FACTS)).toBe(true);
  });

  test.each([
    ["Bachelor's degree in Nursing", ["Bachelor's degree in Nursing"]],
    ["a degree above a bachelor's", ["Master's degree"]],
    ["a certificate alone", ["AWS certification"]],
    ["one quote that does not fit", ["Bachelor's degree", "Master's degree"]],
    ["degrees in a field not held", ["Bachelor's", "Degrees in Nursing"]],
    ["an equivalent that is not said so", ["Bachelor's degree or similar"]],
    ["no quote", []],
  ])("is false for %s", (_case, quotes) => {
    expect(isDegreeAskMet(quotes, FACTS)).toBe(false);
  });

  test("passes over a quote that names no degree", () => {
    const quotes = ["AWS certification", "Bachelor's degree"];

    expect(isDegreeAskMet(quotes, FACTS)).toBe(true);
  });

  // "is" is taken out as a word, not out of one.
  test("takes no letters out of a longer word", () => {
    expect(
      isDegreeAskMet(["Degree in History"], {
        ...FACTS,
        degreeAreas: ["History"],
      }),
    ).toBe(true);
    expect(isDegreeAskMet(["Bachelor's thesis"], FACTS)).toBe(false);
  });

  test("is false with no degree in the bank", () => {
    expect(
      isDegreeAskMet(["Bachelor's degree"], {
        ...FACTS,
        degreeAreas: undefined,
      }),
    ).toBe(false);
  });
});
