import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import {
  getPublicPage,
  type ResolveHost,
} from "@job-finder/http-client/public-page";
import type { HttpResponse } from "@job-finder/http-client/send-request";
import { errorMessage } from "@job-finder/utilities/error-message";
import { secondsAfter } from "@job-finder/utilities/moments";
import type { FetchedListing, ListingClient } from "./listing-client.ts";

export const LISTING_TIMEOUT_MILLISECONDS = 30_000;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
const WHOLE_SECONDS = /^\d+$/;
// An HTTP date names its weekday and month in letters. Date.parse accepts
// strings such as "1.5" that are no date.
const HAS_LETTERS = /[a-z]/i;

function retryAfterOf(header: string | undefined, now: Date): Date | undefined {
  const value = header?.trim() ?? "";
  if (WHOLE_SECONDS.test(value)) {
    return secondsAfter(now, Number(value));
  }
  const date = new Date(value);
  return HAS_LETTERS.test(value) && !Number.isNaN(date.getTime())
    ? date
    : undefined;
}

function toFetched(response: HttpResponse, now: Date): FetchedListing {
  if (response.status === HTTP_OK) {
    return { kind: "page", html: response.body };
  }
  if (response.status === HTTP_NOT_FOUND || response.status === HTTP_GONE) {
    return { kind: "gone" };
  }
  return {
    kind: "refused",
    reason: siteAnsweredMessage(response.status),
    retryAfter: retryAfterOf(
      response.headers.get("Retry-After") ?? undefined,
      now,
    ),
    status: response.status,
    answerBytes: Buffer.byteLength(response.body),
  };
}

// Both settings are there for the tests.
export function createRealListingClient(
  timeoutMilliseconds = LISTING_TIMEOUT_MILLISECONDS,
  resolveHost?: ResolveHost,
): ListingClient {
  return {
    async fetchListing(address, now = new Date()) {
      let response: HttpResponse;
      try {
        response = await getPublicPage(address, {
          timeoutMilliseconds,
          resolveHost,
        });
      } catch (error) {
        return {
          kind: "refused",
          reason: errorMessage(error),
          retryAfter: undefined,
          status: undefined,
          answerBytes: undefined,
        };
      }
      return toFetched(response, now);
    },
  };
}
