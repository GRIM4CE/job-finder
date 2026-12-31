import type { ListingRow } from "@job-finder/database/listing-queries";
import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";

function salaryOf(listing: ListingRow): ListingDetails["salary"] {
  if (
    listing.salary_minimum_cents === null ||
    listing.salary_maximum_cents === null ||
    listing.salary_period === null ||
    listing.salary_currency === null
  ) {
    return undefined;
  }
  return {
    minimumCents: listing.salary_minimum_cents,
    maximumCents: listing.salary_maximum_cents,
    period: listing.salary_period,
    currency: listing.salary_currency,
  };
}

export function listingRowDetails(listing: ListingRow): ListingDetails {
  return {
    isOpen: listing.is_open === null ? undefined : listing.is_open === 1,
    locationText: listing.location_text ?? undefined,
    salary: salaryOf(listing),
    description: listing.description ?? undefined,
    industry: listing.industry ?? undefined,
    postedAt:
      listing.posted_at === null ? undefined : new Date(listing.posted_at),
  };
}
