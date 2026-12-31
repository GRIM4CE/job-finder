import { readerNameFor } from "@job-finder/job-posting-client/read-listing";
import { isWebAddress } from "@job-finder/utilities/web-address";

// LinkedIn answers "too many requests" when it is asked too often (record
// 0080).
const SITE_GAP_MILLISECONDS = 30_000;

function siteOf(address: string | null): string | undefined {
  return isWebAddress(address)
    ? (readerNameFor(address) ?? new URL(address).host)
    : undefined;
}

// It lives in the worker's memory and starts empty.
export type SiteGap = {
  // An address with no site is never held, because no page is asked for.
  isHeld(address: string | null, now: Date): boolean;
  // The moment is the clock's, taken when the page is asked for.
  recordAsked(address: string): void;
};

export function createSiteGap(clock: () => Date = () => new Date()): SiteGap {
  const askedAt = new Map<string, number>();
  return {
    isHeld(address, now) {
      const site = siteOf(address);
      const last = site === undefined ? undefined : askedAt.get(site);
      return last !== undefined && now.getTime() - last < SITE_GAP_MILLISECONDS;
    },
    recordAsked(address) {
      const site = siteOf(address);
      if (site !== undefined) {
        askedAt.set(site, clock().getTime());
      }
    },
  };
}
