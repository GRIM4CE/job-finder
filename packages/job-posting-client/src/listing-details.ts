// A reader leaves out what the page does not say, and never guesses.
export type ListingDetails = {
  readonly isOpen: boolean | undefined;
  // As the listing words it.
  readonly locationText: string | undefined;
  readonly salary: ListingSalary | undefined;
  // Plain text.
  readonly description: string | undefined;
  readonly industry: string | undefined;
  readonly postedAt: Date | undefined;
  // As the page states them. A listing from an alert ignores both.
  readonly title?: string;
  readonly company?: string;
};

// Whole cents of the currency (an ISO 4217 code). A single figure is both ends.
export type ListingSalary = {
  readonly minimumCents: number;
  readonly maximumCents: number;
  readonly period: "year" | "hour";
  readonly currency: string;
};

// Stored in the listing table's `reader` column.
export type ListingReaderName = "built_in" | "linkedin" | "claude";
