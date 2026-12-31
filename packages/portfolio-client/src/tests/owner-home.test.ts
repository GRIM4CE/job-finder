import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { ownerHomeOf } from "../owner-home.ts";
import { type ResumeBank, readResumeBank } from "../resume-bank.ts";

const FIXTURE = path.join(
  import.meta.dirname,
  "../../fixtures/first-published-resume.json",
);

function fixtureBank(
  location: Partial<ResumeBank["location"]> = {},
): ResumeBank {
  const reading = readResumeBank(readFileSync(FIXTURE, "utf8"));
  if (!reading.isRead) {
    throw new Error(`The fixture is ${reading.failure}.`);
  }
  return {
    ...reading.bank,
    location: { ...reading.bank.location, ...location },
  };
}

describe("ownerHomeOf", () => {
  test("gives the city, the region and the country's English name for the code", () => {
    expect(ownerHomeOf(fixtureBank())).toStrictEqual({
      city: "Springfield",
      region: "IL",
      country: "United States",
    });
  });

  test("trims the city, the region and the code", () => {
    const bank = fixtureBank({
      city: " Springfield ",
      region: " IL ",
      countryCode: " US ",
    });

    expect(ownerHomeOf(bank)).toStrictEqual({
      city: "Springfield",
      region: "IL",
      country: "United States",
    });
  });

  test("gives nothing for a city or a region that is empty or blank", () => {
    const bank = fixtureBank({ city: "", region: "  " });

    expect(ownerHomeOf(bank)).toStrictEqual({
      city: undefined,
      region: undefined,
      country: "United States",
    });
  });

  test.each(["", "  ", "QQ", "ZZ", "USA"])(
    "gives no country for the code %j",
    (countryCode) => {
      expect(ownerHomeOf(fixtureBank({ countryCode }))).toStrictEqual({
        city: "Springfield",
        region: "IL",
        country: undefined,
      });
    },
  );

  test("gives nothing with no bank", () => {
    expect(ownerHomeOf(undefined)).toStrictEqual({
      city: undefined,
      region: undefined,
      country: undefined,
    });
  });
});
