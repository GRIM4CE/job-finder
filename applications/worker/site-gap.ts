import type { FetchedListing } from "@job-finder/job-posting-client/listing-client";
import { readerNameFor } from "@job-finder/job-posting-client/read-listing";
import { hoursAfter, minutesAfter } from "@job-finder/utilities/moments";
import { isWebAddress } from "@job-finder/utilities/web-address";

// LinkedIn answers "too many requests" when it is asked too often.
const SITE_GAP_MILLISECONDS = 30_000;
// Asking on after a refusal keeps a site refusing, and each refusal uses up one
// of a posting's few tries.
const PAUSE_MINUTES = 15;
const LONGEST_PAUSE_HOURS = 1;

export function siteOf(address: string | null): string | undefined {
  return isWebAddress(address)
    ? (readerNameFor(address) ?? new URL(address).host)
    : undefined;
}

// The site's own wait counts when it is longer, up to an hour.
function pauseEnd(retryAfter: Date | undefined, now: Date): Date {
  const standard = minutesAfter(now, PAUSE_MINUTES);
  const latest = hoursAfter(now, LONGEST_PAUSE_HOURS);
  const wanted =
    retryAfter !== undefined && retryAfter > standard ? retryAfter : standard;
  return wanted > latest ? latest : wanted;
}

// It lives in the worker's memory and starts empty.
export type SiteGap = {
  // An address with no site is never held, because no page is asked for.
  isHeld(address: string | null, now: Date): boolean;
  // True for a while after the site refused a page.
  isPaused(address: string | null, now: Date): boolean;
  // The moment is the clock's, taken when the page is asked for.
  recordAsked(address: string): void;
  recordAnswer(address: string, fetched: FetchedListing): void;
};

export function createSiteGap(clock: () => Date = () => new Date()): SiteGap {
  const askedAt = new Map<string, number>();
  const pausedUntil = new Map<string, Date>();
  return {
    isHeld(address, now) {
      const site = siteOf(address);
      const last = site === undefined ? undefined : askedAt.get(site);
      return last !== undefined && now.getTime() - last < SITE_GAP_MILLISECONDS;
    },
    isPaused(address, now) {
      const site = siteOf(address);
      const end = site === undefined ? undefined : pausedUntil.get(site);
      return end !== undefined && now < end;
    },
    recordAnswer(address, fetched) {
      const site = siteOf(address);
      if (site !== undefined && fetched.kind === "refused") {
        pausedUntil.set(site, pauseEnd(fetched.retryAfter, clock()));
      }
    },
    recordAsked(address) {
      const site = siteOf(address);
      if (site !== undefined) {
        askedAt.set(site, clock().getTime());
      }
    },
  };
}
