import { readFile } from "node:fs/promises";
import { get } from "@job-finder/http-client/send-request";
import {
  type Environment,
  readVariable,
} from "@job-finder/utilities/environment";

const FETCH_TIMEOUT_MILLISECONDS = 20_000;

export type ResumeFileFetch =
  | { readonly isFetched: true; readonly body: string }
  | { readonly isFetched: false; readonly failure: "unreachable" };

const UNREACHABLE: ResumeFileFetch = {
  isFetched: false,
  failure: "unreachable",
};

// no-store: no copy the client keeps may answer, and Node asks the host's
// cache for a fresh one (records 0128 and 0130).
async function fetchFromHost(address: string): Promise<ResumeFileFetch> {
  try {
    const response = await get(address, {
      timeoutMilliseconds: FETCH_TIMEOUT_MILLISECONDS,
      cache: "no-store",
    });
    return response.isSuccess
      ? { isFetched: true, body: response.body }
      : UNREACHABLE;
  } catch {
    return UNREACHABLE;
  }
}

async function readFakeFile(filePath: string): Promise<ResumeFileFetch> {
  try {
    return { isFetched: true, body: await readFile(filePath, "utf8") };
  } catch {
    return UNREACHABLE;
  }
}

export function fetchResumeFile(
  address: string,
  environment: Environment,
): Promise<ResumeFileFetch> {
  return readVariable(environment, "PORTFOLIO_CLIENT") === "fake"
    ? readFakeFile(readVariable(environment, "PORTFOLIO_FAKE_FILE_PATH"))
    : fetchFromHost(address);
}
