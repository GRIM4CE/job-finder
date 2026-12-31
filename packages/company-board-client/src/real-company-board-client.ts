import { get, getStream } from "@job-finder/http-client/send-request";
import { isObject } from "@job-finder/utilities/type-checks";
import type { CompanyBoardClient, ListedJob } from "./company-board-client.ts";
import { type JobLink, jobLinkOf } from "./job-link.ts";
import { readAshbyJob } from "./read-ashby-job.ts";
import { readGreenhouseJob } from "./read-greenhouse-job.ts";
import { readLeverJob } from "./read-lever-job.ts";
import { readWorkableJob } from "./read-workable-job.ts";

const COLLECTION_ADDRESS =
  "https://raw.githubusercontent.com/Riley-Dorrington/job-board-data/HEAD/data/chunks";
const WORKABLE_ADDRESS = "https://apply.workable.com";
export const COMPANY_BOARD_TIMEOUT_MILLISECONDS = 20_000;
// A file of the collection is read as it arrives, so its limit covers both.
const COLLECTION_TIMEOUT_MILLISECONDS = 60_000;
const HTTP_OK = 200;
const HTTP_REDIRECTS_FROM = 300;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_GONE = 410;
// Each says that the board does not have the job.
const GONE_STATUSES = new Set([HTTP_BAD_REQUEST, HTTP_NOT_FOUND, HTTP_GONE]);
const REDIRECTED_JOB = /^\/([^/]+)\/j\/[^/]+\/?$/;
const NO_SUCH_JOB_PATH = /^\/oops\/?$/;

function refusal(status: number): Error {
  return new Error(
    `A company's board answered with status ${String(status)} and no job.`,
  );
}

async function jobAnswer(
  address: string,
  timeoutMilliseconds: number,
): Promise<Readonly<Record<string, unknown>> | "gone"> {
  const response = await get(address, { timeoutMilliseconds });
  if (GONE_STATUSES.has(response.status)) {
    return "gone";
  }
  if (response.status !== HTTP_OK || !isObject(response.json)) {
    throw refusal(response.status);
  }
  return response.json;
}

// Workable's link for a job redirects to the account's own, or to /oops.
// Undefined for a job it does not have.
async function workableAccount(
  id: string,
  timeoutMilliseconds: number,
): Promise<string | undefined> {
  const address = `${WORKABLE_ADDRESS}/j/${id}`;
  const { status, headers } = await get(address, {
    timeoutMilliseconds,
    redirect: "manual",
  });
  if (GONE_STATUSES.has(status)) {
    return undefined;
  }
  const location = headers.get("Location");
  const isRedirect = status >= HTTP_REDIRECTS_FROM && status < HTTP_BAD_REQUEST;
  if (!isRedirect || location === null) {
    throw refusal(status);
  }
  const { pathname } = new URL(location, address);
  if (NO_SUCH_JOB_PATH.test(pathname)) {
    return undefined;
  }
  const account = REDIRECTED_JOB.exec(pathname)?.[1];
  if (account === undefined) {
    throw refusal(status);
  }
  return account;
}

async function findWorkableJob(
  id: string,
  listed: ListedJob,
  timeoutMilliseconds: number,
) {
  const account = await workableAccount(id, timeoutMilliseconds);
  if (account === undefined) {
    return "gone";
  }
  const answer = await jobAnswer(
    `${WORKABLE_ADDRESS}/api/v2/accounts/${account}/jobs/${id}`,
    timeoutMilliseconds,
  );
  return answer === "gone" ? "gone" : readWorkableJob(answer, listed);
}

// Greenhouse's account is the row's company. The others' come from a link, where
// they are written for an address already.
function addressOf(link: Exclude<JobLink, { board: "workable" }>): string {
  if (link.board === "greenhouse") {
    const account = encodeURIComponent(link.account);
    return `https://boards-api.greenhouse.io/v1/boards/${account}/jobs/${link.id}?pay_transparency=true`;
  }
  return link.board === "lever"
    ? `https://api.lever.co/v0/postings/${link.account}/${link.id}?mode=json`
    : `https://api.ashbyhq.com/posting-api/job-board/${link.account}?includeCompensation=true`;
}

async function findJob(listed: ListedJob, timeoutMilliseconds: number) {
  const link = jobLinkOf(listed.url, listed.company);
  if (link === undefined) {
    return "gone";
  }
  if (link.board === "workable") {
    return findWorkableJob(link.id, listed, timeoutMilliseconds);
  }
  const answer = await jobAnswer(addressOf(link), timeoutMilliseconds);
  if (answer === "gone") {
    return "gone";
  }
  if (link.board === "greenhouse") {
    return readGreenhouseJob(answer, listed);
  }
  return link.board === "lever"
    ? readLeverJob(answer, listed)
    : readAshbyJob(answer, link.id, listed);
}

// The time limit of a board's answer is there for the tests.
export function createRealCompanyBoardClient(
  timeoutMilliseconds = COMPANY_BOARD_TIMEOUT_MILLISECONDS,
): CompanyBoardClient {
  return {
    async readManifest() {
      const response = await get(`${COLLECTION_ADDRESS}/jobs_manifest.json`, {
        timeoutMilliseconds: COLLECTION_TIMEOUT_MILLISECONDS,
      });
      if (response.status !== HTTP_OK) {
        throw new Error(
          `The collection of company boards answered with status ${String(response.status)}.`,
        );
      }
      return response.json;
    },
    async readChunk(fileName) {
      const { status, body } = await getStream(
        `${COLLECTION_ADDRESS}/${encodeURIComponent(fileName)}`,
        { timeoutMilliseconds: COLLECTION_TIMEOUT_MILLISECONDS },
      );
      if (status !== HTTP_OK) {
        throw new Error(
          `The collection of company boards answered with status ${String(status)}.`,
        );
      }
      return body;
    },
    readJob: (listed) => findJob(listed, timeoutMilliseconds),
  };
}
