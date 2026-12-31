import { describe, expect, test } from "vitest";
import { checkLocation } from "../location-rule.ts";

const COUNTRY_REASON =
  "The listing does not take applicants who live in the home country.";
const FAR_REASON = "The job needs in-person work too far from the home city.";
const PASS_REASON = "Nothing in the listing rules out applying from home.";

describe("checkLocation", () => {
  test("filters 0.29 for the country, with the country reason", () => {
    expect(
      checkLocation({ countryAccepted: 0.29, inPersonReachable: 0.9 }),
    ).toEqual({ outcome: "filtered", reason: COUNTRY_REASON });
  });

  test("filters 0.29 for the in-person work, with the distance reason", () => {
    expect(
      checkLocation({ countryAccepted: 0.9, inPersonReachable: 0.29 }),
    ).toEqual({ outcome: "filtered", reason: FAR_REASON });
  });

  test("gives the country reason when both are under 0.3", () => {
    expect(
      checkLocation({ countryAccepted: 0.1, inPersonReachable: 0.1 }),
    ).toEqual({ outcome: "filtered", reason: COUNTRY_REASON });
  });

  test.each([0.3, 0.5, 0.95])("passes %s on both answers", (probability) => {
    expect(
      checkLocation({
        countryAccepted: probability,
        inPersonReachable: probability,
      }),
    ).toEqual({ outcome: "pass", reason: PASS_REASON });
  });

  test("never filters on an in-person answer that was not asked", () => {
    expect(
      checkLocation({ countryAccepted: 0.9, inPersonReachable: undefined }),
    ).toEqual({ outcome: "pass", reason: PASS_REASON });
  });
});
