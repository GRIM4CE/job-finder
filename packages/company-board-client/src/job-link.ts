// The links of the collection's rows that the company's own board can be asked
// about, and the board's account and id in each.
import { isWebAddress } from "@job-finder/utilities/web-address";

export type JobLink =
  | {
      readonly board: "greenhouse" | "lever" | "ashby";
      readonly account: string;
      readonly id: string;
    }
  // Its account comes from where the link redirects.
  | { readonly board: "workable"; readonly id: string };

const GREENHOUSE_HOSTS = new Set([
  "job-boards.greenhouse.io",
  "boards.greenhouse.io",
  "job-boards.eu.greenhouse.io",
]);
const GREENHOUSE_PATH = /^\/[^/]+\/jobs\/(\d+)$/;
const GREENHOUSE_ID = /^\d+$/;
// Lever and Ashby share a shape: an account, then a UUID.
const ACCOUNT_AND_UUID =
  /^\/([^/]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const UUID_HOSTS: Readonly<Record<string, "lever" | "ashby">> = {
  "jobs.lever.co": "lever",
  "jobs.ashbyhq.com": "ashby",
};
const WORKABLE_HOST = "apply.workable.com";
const WORKABLE_PATH = /^\/j\/([a-z0-9]+)$/i;

function greenhouseLinkOf(url: URL, company: string): JobLink | undefined {
  const id = GREENHOUSE_HOSTS.has(url.host)
    ? GREENHOUSE_PATH.exec(url.pathname)?.[1]
    : undefined;
  return id === undefined
    ? undefined
    : { board: "greenhouse", account: company, id };
}

function uuidLinkOf({ host, pathname }: URL): JobLink | undefined {
  const [, account, id] = Object.hasOwn(UUID_HOSTS, host)
    ? (ACCOUNT_AND_UUID.exec(pathname) ?? [])
    : [];
  return account === undefined || id === undefined
    ? undefined
    : { board: UUID_HOSTS[host], account, id };
}

function workableLinkOf({ host, pathname }: URL): JobLink | undefined {
  const id =
    host === WORKABLE_HOST ? WORKABLE_PATH.exec(pathname)?.[1] : undefined;
  return id === undefined ? undefined : { board: "workable", id };
}

// The link of one of the boards' own sites.
function hostedLinkOf(url: URL, company: string): JobLink | undefined {
  return url.protocol === "https:"
    ? (greenhouseLinkOf(url, company) ?? uuidLinkOf(url) ?? workableLinkOf(url))
    : undefined;
}

// The account in the link of a job on one of Greenhouse's own hosts, and
// nothing for any other link.
export function greenhouseAccountOf(address: string): string | undefined {
  if (!isWebAddress(address)) {
    return undefined;
  }
  const url = new URL(address);
  return greenhouseLinkOf(url, "") === undefined
    ? undefined
    : url.pathname.split("/")[1];
}

// A company's own site can show a Greenhouse job under its own address.
function embeddedLinkOf(url: URL, company: string): JobLink | undefined {
  const id = url.searchParams.get("gh_jid") ?? "";
  return GREENHOUSE_ID.test(id)
    ? { board: "greenhouse", account: company, id }
    : undefined;
}

// Undefined for a link of any other shape. The company is the row's, which is
// Greenhouse's name for the account in every link.
export function jobLinkOf(
  address: string,
  company: string,
): JobLink | undefined {
  if (!isWebAddress(address)) {
    return undefined;
  }
  const url = new URL(address);
  return hostedLinkOf(url, company) ?? embeddedLinkOf(url, company);
}
