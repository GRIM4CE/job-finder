import { describe, expect, test } from "vitest";
import {
  salaryFromDescription,
  salaryFromPayBlock,
} from "../linkedin-salary.ts";

function year(minimumCents: number, maximumCents: number) {
  return { minimumCents, maximumCents, period: "year", currency: "USD" };
}

function hour(minimumCents: number, maximumCents: number) {
  return { minimumCents, maximumCents, period: "hour", currency: "USD" };
}

describe("the examples of the issue", () => {
  test.each([
    ["$140,000.00/yr - $240,000.00/yr", year(14_000_000, 24_000_000)],
    ["$45.00/hr - $60.00/hr", hour(4500, 6000)],
  ])("the pay block %s", (text, salary) => {
    expect(salaryFromPayBlock(text)).toEqual(salary);
  });

  test.each([
    [
      "Posted Salary Range USD $95,500.00 - USD $149,200.00 /Yr.",
      year(9_550_000, 14_920_000),
    ],
    [
      "Full-time | Remote | Permanent $140K-$240K + Equity",
      year(14_000_000, 24_000_000),
    ],
    ["$60 - $75 per hour", hour(6000, 7500)],
    ["$120,000 – $150,000 a year", year(12_000_000, 15_000_000)],
    ["$55 to $65/hr", hour(5500, 6500)],
    [
      "Summary: $140K-$240K. Benefits: health, and $140K - $240K in total pay.",
      year(14_000_000, 24_000_000),
    ],
    ["$120K-$140K for one level and $150K-$170K for another", undefined],
    ["$500 signing bonus", undefined],
    ["$10,000 - $15,000 per month", undefined],
    ["$10K-$15K/mo", undefined],
    ["$2,500 to $3,000 USD (weekly)", undefined],
  ])("the description %s", (text, salary) => {
    expect(salaryFromDescription(text)).toEqual(salary);
  });

  test("a description with no amounts and no range gives none", () => {
    expect(salaryFromDescription("We build things.")).toBeUndefined();
    expect(salaryFromDescription("")).toBeUndefined();
  });
});

describe("the pay block", () => {
  test("a single amount fills both ends", () => {
    expect(salaryFromPayBlock("$85,000.00/yr")).toEqual(
      year(8_500_000, 8_500_000),
    );
    expect(salaryFromPayBlock("$52.50/hr")).toEqual(hour(5250, 5250));
  });

  test("reads cents, no cents, a plain number and white space around it", () => {
    expect(salaryFromPayBlock("  $19.99/hr -\n $25/hr \n")).toEqual(
      hour(1999, 2500),
    );
    expect(salaryFromPayBlock("$90000/yr - $120,000/yr")).toEqual(
      year(9_000_000, 12_000_000),
    );
  });

  test("reads the units in any letter case", () => {
    expect(salaryFromPayBlock("$80,000/YR - $90,000/Yr")).toEqual(
      year(8_000_000, 9_000_000),
    );
  });

  test.each([
    "$9,000/mo - $11,000/mo",
    "$900/wk",
    "$100/day",
    "$140,000",
    "$140,000/year",
    "$50/yr - $20/hr",
    "$50/hr - $20/mo",
    "$140,000/yr - ",
    "$140,000/yr - 240,000/yr",
    "€90,000/yr",
    "£90,000/yr",
    "CA$90,000/yr",
    "USD 90,000/yr",
    "90,000/yr",
    "$1,00/yr",
    "",
    "Competitive",
  ])("gives no salary for %j", (text) => {
    expect(salaryFromPayBlock(text)).toBeUndefined();
  });
});

describe("the description: amounts", () => {
  test.each([
    ["$140K-$240K", year(14_000_000, 24_000_000)],
    ["$140k-$240k", year(14_000_000, 24_000_000)],
    ["$140.5K - $240K", year(14_050_000, 24_000_000)],
    ["USD $95,500.00 - USD $149,200.00", year(9_550_000, 14_920_000)],
    ["$95,500 - $149,200", year(9_550_000, 14_920_000)],
    ["USD$95,500 - USD$149,200", year(9_550_000, 14_920_000)],
    ["$95,500.50 - $149,200.25", year(9_550_050, 14_920_025)],
    ["$1,000,000 - $2,000,000", year(100_000_000, 200_000_000)],
    ["usd $95,500 - usd $149,200", year(9_550_000, 14_920_000)],
  ])("reads %s", (text, salary) => {
    expect(salaryFromDescription(text)).toEqual(salary);
  });

  test.each([
    ["$140K-$240K", year(14_000_000, 24_000_000)],
    ["$140K - $240K", year(14_000_000, 24_000_000)],
    ["$140K – $240K", year(14_000_000, 24_000_000)],
    ["$140K — $240K", year(14_000_000, 24_000_000)],
    ["$140K to $240K", year(14_000_000, 24_000_000)],
    ["$140K TO $240K", year(14_000_000, 24_000_000)],
    ["$60-$75/hr", hour(6000, 7500)],
    ["$60 – $75/hr", hour(6000, 7500)],
    ["$60—$75/hr", hour(6000, 7500)],
    ["$153,000—$376,000 USD", year(15_300_000, 37_600_000)],
    ["$60to$75/hr", hour(6000, 7500)],
    ["$60 To $75/hr", hour(6000, 7500)],
  ])("reads the separator in %s", (text, salary) => {
    expect(salaryFromDescription(text)).toEqual(salary);
  });
});

describe("the description: periods", () => {
  test.each([
    ["/yr", "year"],
    ["/year", "year"],
    [" /Yr", "year"],
    [" per year", "year"],
    [" Per Year", "year"],
    [" a year", "year"],
    [" annually", "year"],
    [" ANNUALLY", "year"],
    ["/hr", "hour"],
    ["/hour", "hour"],
    [" / hour", "hour"],
    [" per hour", "hour"],
    [" an hour", "hour"],
    [" AN HOUR", "hour"],
  ])("the marker %j after small amounts", (marker, period) => {
    expect(salaryFromDescription(`$20 - $30${marker}.`)?.period).toBe(period);
    expect(salaryFromDescription(`$20 - $30${marker} and more`)).toEqual({
      minimumCents: 2000,
      maximumCents: 3000,
      period,
      currency: "USD",
    });
  });

  test("a marker beats the size of the amounts", () => {
    expect(salaryFromDescription("$50,000 - $60,000 per hour")?.period).toBe(
      "hour",
    );
    expect(salaryFromDescription("$20 - $30 a year")?.period).toBe("year");
  });

  test("a marker must come straight after the second amount", () => {
    expect(salaryFromDescription("$20 - $30 paid per hour")).toBeUndefined();
    expect(salaryFromDescription("per hour: $20 - $30")).toBeUndefined();
    expect(salaryFromDescription("$20 - $30/hourly")).toBeUndefined();
  });

  test("without a marker, amounts of 1,000 dollars or more are a year", () => {
    expect(salaryFromDescription("$1,000 - $2,000")?.period).toBe("year");
    expect(salaryFromDescription("$140,000 - $240,000")?.period).toBe("year");
  });

  test("without a marker, smaller amounts give no salary", () => {
    expect(salaryFromDescription("$60 - $75")).toBeUndefined();
    expect(salaryFromDescription("$999 - $1,200")).toBeUndefined();
    expect(salaryFromDescription("$500 - $999")).toBeUndefined();
  });
});

describe("the description: copies of one range", () => {
  test("a copy with no known period takes the period of a marked copy, in either order", () => {
    expect(
      salaryFromDescription("Pay: $60 - $75. Benefits: $60 - $75 per hour"),
    ).toEqual(hour(6000, 7500));
    expect(
      salaryFromDescription("Pay: $60 - $75 per hour. Benefits: $60 - $75"),
    ).toEqual(hour(6000, 7500));
  });

  test("copies that give the same period, by marker or by size, are one range", () => {
    expect(
      salaryFromDescription("$140,000 - $240,000, or $140K-$240K a year"),
    ).toEqual(year(14_000_000, 24_000_000));
    expect(
      salaryFromDescription("$140K-$240K, or $140,000 - $240,000 per year"),
    ).toEqual(year(14_000_000, 24_000_000));
    expect(
      salaryFromDescription("$60 - $75/hr, or $60.00 - $75.00 an hour"),
    ).toEqual(hour(6000, 7500));
  });

  test("copies that give two different periods give none, in either order", () => {
    expect(
      salaryFromDescription("$120K-$140K or $120,000 - $140,000 per hour"),
    ).toBeUndefined();
    expect(
      salaryFromDescription("$120,000 - $140,000 per hour or $120K-$140K"),
    ).toBeUndefined();
    expect(
      salaryFromDescription("$60 - $75 per hour or $60 - $75 a year"),
    ).toBeUndefined();
  });

  test("copies that none give a period for give none", () => {
    expect(
      salaryFromDescription("$60 - $75 and again $60 - $75"),
    ).toBeUndefined();
  });

  test("a period decided by size or by K counts as a period of its copy", () => {
    expect(
      salaryFromDescription("$140K-$240K, $140,000 - $240,000 per hour"),
    ).toBeUndefined();
  });
});

describe("the description: other pay periods", () => {
  const markers = [
    "/month",
    "/mo",
    "/week",
    "/wk",
    "/day",
    "/pay period",
    "per month",
    "per mo",
    "per week",
    "per wk",
    "per day",
    "per pay period",
    "a month",
    "a mo",
    "a week",
    "a wk",
    "a day",
    "a pay period",
    "monthly",
    "semimonthly",
    "semi-monthly",
    "weekly",
    "biweekly",
    "bi-weekly",
    "daily",
  ];

  test.each(markers)(
    "the marker %j gives no salary, for dollar and K ranges of any size",
    (marker) => {
      for (const range of [
        "$10,000 - $15,000",
        "$20 - $30",
        "$2,500 to $3,000",
        "$140,000 - $240,000",
        "$10K-$15K",
        "$1K-$2K",
      ]) {
        expect(salaryFromDescription(`${range} ${marker}`)).toBeUndefined();
        expect(
          salaryFromDescription(
            `${range}${marker.startsWith("/") ? marker : ` ${marker}`}.`,
          ),
        ).toBeUndefined();
      }
    },
  );

  test.each([
    "/MONTH",
    "Per Month",
    "A WEEK",
    "BiWeekly",
    "MONTHLY",
    "/ Mo",
    "Per  Pay  Period",
  ])("the marker %j is read in any letter case and spacing", (marker) => {
    expect(
      salaryFromDescription(`$10,000 - $15,000 ${marker}`),
    ).toBeUndefined();
    expect(
      salaryFromDescription(
        `$10K-$15K${marker.startsWith("/") ? "" : " "}${marker}`,
      ),
    ).toBeUndefined();
  });

  test.each([
    "$2,500 to $3,000 USD (weekly)",
    "$2,500 to $3,000 USD weekly",
    "$2,500 to $3,000 (weekly)",
    "$2,500 to $3,000 [per week]",
    "$2,500 to $3,000 {weekly}",
    "$2,500 to $3,000 USD (a week)",
    "USD $2,500 - USD $3,000 USD/wk",
    "$10K-$15K USD (monthly)",
    "$10,000 - $15,000 (USD per month)",
    "$10K-$15K (USD monthly)",
    "$10K-$15K (USD/month)",
    "$10K-$15K (per month)",
    "$10K-$15K(monthly)",
  ])("USD or an opening bracket may stand before the marker in %j", (text) => {
    expect(salaryFromDescription(text)).toBeUndefined();
  });

  test("the same amounts with such a marker in one place and another marker, or none, in another give none, in either order", () => {
    for (const other of [
      "$10,000 - $15,000/yr",
      "$10,000 - $15,000 per year",
      "$10,000 - $15,000 per hour",
      "$10,000 - $15,000",
      "$10K-$15K",
    ]) {
      expect(
        salaryFromDescription(`${other}. Or $10,000 - $15,000 per month.`),
      ).toBeUndefined();
      expect(
        salaryFromDescription(`$10,000 - $15,000 per month. Or ${other}.`),
      ).toBeUndefined();
    }
    expect(
      salaryFromDescription("$60 - $75 per hour, or $60 - $75 a day"),
    ).toBeUndefined();
  });

  test("a different range elsewhere still gives none", () => {
    expect(
      salaryFromDescription("$10,000 - $15,000 per month, $120K-$140K"),
    ).toBeUndefined();
    expect(
      salaryFromDescription("$120K-$140K, $10,000 - $15,000 per month"),
    ).toBeUndefined();
  });

  test("a range elsewhere with the marker of another period is not touched by it", () => {
    expect(
      salaryFromDescription("$60 - $75 per hour. Lunch is $10 - $15 a day."),
    ).toBeUndefined();
  });

  test("per annum and per yr are read as before", () => {
    expect(salaryFromDescription("$140,000 - $240,000 per annum")).toEqual(
      year(14_000_000, 24_000_000),
    );
    expect(salaryFromDescription("$140,000 - $240,000 per yr")).toEqual(
      year(14_000_000, 24_000_000),
    );
    expect(salaryFromDescription("$60 - $75 per annum")).toBeUndefined();
  });

  test.each([
    "a daytime role",
    "per model",
    "per monitor",
    "a weekend shift",
    "a dayshift",
    "per weekday",
    "monthlyish",
    "dailyness",
  ])("a word that only starts like a marker, in %j, is not one", (words) => {
    const text = `$140,000 - $240,000 for ${words}`;
    expect(salaryFromDescription(`$140,000 - $240,000 ${words}`)).toEqual(
      salaryFromDescription("$140,000 - $240,000"),
    );
    expect(salaryFromDescription(text)).toEqual(year(14_000_000, 24_000_000));
    expect(salaryFromDescription(`$140K-$240K ${words}`)).toEqual(
      year(14_000_000, 24_000_000),
    );
    expect(salaryFromDescription(`$60 - $75 ${words}`)).toBeUndefined();
  });

  test("a marker that is not straight after the second amount does not count", () => {
    expect(salaryFromDescription("$10,000 - $15,000, paid monthly")).toEqual(
      year(1_000_000, 1_500_000),
    );
    expect(salaryFromDescription("Paid monthly: $10,000 - $15,000")).toEqual(
      year(1_000_000, 1_500_000),
    );
  });
});

describe("the description: what is no range or too many", () => {
  test("a single amount, with or without a marker, gives none", () => {
    expect(salaryFromDescription("Pay is $140K")).toBeUndefined();
    expect(salaryFromDescription("$75,000 per year")).toBeUndefined();
    expect(salaryFromDescription("Up to $50/hr")).toBeUndefined();
  });

  test("a K amount paired with a plain amount is no range", () => {
    expect(salaryFromDescription("$140K-$240,000")).toBeUndefined();
    expect(salaryFromDescription("$140,000-$240K")).toBeUndefined();
  });

  test("two different ranges give none, even when the same one is also repeated", () => {
    expect(
      salaryFromDescription("$120K-$140K, $150K-$170K, and $120K-$140K"),
    ).toBeUndefined();
    expect(
      salaryFromDescription("$120K-$140K or $120,000 - $140,000 per hour"),
    ).toBeUndefined();
  });

  test("the same range written two ways counts once", () => {
    expect(
      salaryFromDescription(
        "Pay $140K-$240K. That is $140,000.00 - $240,000.00 /yr, or $140,000 to $240,000 annually.",
      ),
    ).toEqual(year(14_000_000, 24_000_000));
  });

  test("two ranges with different cent values give none, even when one has no known period", () => {
    expect(salaryFromDescription("$140K-$240K and $60 - $75")).toBeUndefined();
    expect(salaryFromDescription("$60 - $75 and $140K-$240K")).toBeUndefined();
    expect(
      salaryFromDescription("$60 - $75 per hour and $60 - $80 per hour"),
    ).toBeUndefined();
  });

  test("a malformed amount makes no range", () => {
    expect(salaryFromDescription("$1,00 - $2,00")).toBeUndefined();
    expect(salaryFromDescription("$1,0000 - $2,0000")).toBeUndefined();
  });
});
