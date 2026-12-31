import { trimmedText } from "@job-finder/utilities/text-checks";
import type { ResumeBank } from "./resume-bank.ts";

const COUNTRY_NAMES = new Intl.DisplayNames(["en"], {
  type: "region",
  fallback: "none",
});

// ISO 3166's code for a country nobody knows, which has a name here.
const UNKNOWN_COUNTRY_CODE = "ZZ";

export type OwnerHome = {
  readonly city: string | undefined;
  readonly region: string | undefined;
  readonly country: string | undefined;
};

// Undefined for a code with no name, and for one in no code's form.
function countryNameOf(countryCode: string): string | undefined {
  if (countryCode === UNKNOWN_COUNTRY_CODE) {
    return undefined;
  }
  try {
    return COUNTRY_NAMES.of(countryCode);
  } catch {
    return undefined;
  }
}

// Where the owner lives, by the resume bank alone (record 0132).
export function ownerHomeOf(bank: ResumeBank | undefined): OwnerHome {
  return {
    city: trimmedText(bank?.location.city),
    region: trimmedText(bank?.location.region),
    country: countryNameOf(bank?.location.countryCode.trim() ?? ""),
  };
}
