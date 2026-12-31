import { setTimeout as sleep } from "node:timers/promises";
import { get } from "@job-finder/http-client/send-request";
import { isObject } from "@job-finder/utilities/type-checks";
import type { HimalayasClient, HimalayasSearch } from "./himalayas-client.ts";

const API_ADDRESS = "https://himalayas.app/jobs/api";
export const HIMALAYAS_TIMEOUT_MILLISECONDS = 20_000;
const MILLISECONDS_BETWEEN_SEARCHES = 1000;
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
// A guid ends /companies/{company}/jobs/{slug}.
const JOB_OF_GUID = /\/companies\/([^/?#]+)\/jobs\/([^/?#]+)/;

function searchAddress({ query, country, page }: HimalayasSearch): string {
  const parameters = new URLSearchParams({ q: query });
  if (country !== undefined) {
    parameters.set("country", country);
  }
  parameters.set("sort", "recent");
  parameters.set("ai_training", "hide");
  parameters.set("page", String(page));
  return `${API_ADDRESS}/search?${parameters.toString()}`;
}

function jobAddress(guid: string): string | undefined {
  const match = JOB_OF_GUID.exec(guid);
  return match === null
    ? undefined
    : `${API_ADDRESS}/companies/${match[1]}/jobs/${match[2]}`;
}

// The time limit is there for the tests.
export function createRealHimalayasClient(
  timeoutMilliseconds = HIMALAYAS_TIMEOUT_MILLISECONDS,
): HimalayasClient {
  return {
    async searchJobs(search) {
      const response = await get(searchAddress(search), {
        timeoutMilliseconds,
      });
      const answer = response.json;
      if (
        response.status !== HTTP_OK ||
        !isObject(answer) ||
        !Array.isArray(answer.jobs)
      ) {
        throw new Error(
          `Himalayas answered a search with status ${String(response.status)} and no list of jobs.`,
        );
      }
      return answer.jobs as unknown[];
    },
    async pauseBetweenSearches() {
      await sleep(MILLISECONDS_BETWEEN_SEARCHES);
    },
    async isJobClosed(guid) {
      const address = jobAddress(guid);
      if (address === undefined) {
        return false;
      }
      try {
        const { status } = await get(address, { timeoutMilliseconds });
        return status === HTTP_NOT_FOUND || status === HTTP_GONE;
      } catch {
        return false;
      }
    },
  };
}
