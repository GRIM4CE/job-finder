// Which rows of the collection are the job an alert names, by its company and
// its title together. Nothing is guessed: both have to be the same.
import { trimmedText } from "@job-finder/utilities/text-checks";
import { isObject } from "@job-finder/utilities/type-checks";
import type { CompanyBoardClient, ListedJob } from "./company-board-client.ts";
import { momentOf } from "./full-job.ts";
import { jobLinkOf } from "./job-link.ts";
import {
  type Home,
  type HomeCountry,
  homeOf,
  isElsewhere,
  isOfReadBoard,
  namedJobOf,
} from "./keep-row.ts";
import { readCollection } from "./read-collection.ts";

const COMPANY_FORM_WORDS: ReadonlySet<string> = new Set(
  "inc llc ltd corp corporation co company gmbh plc lp limited incorporated group holdings technologies technology labs hq ai io software systems the".split(
    " ",
  ),
);
// A shorter form must be the whole of the other.
const SHORTEST_BEGINNING = 4;
// A plain ending of the host, with no dot asked for before it.
const ACCOUNT_HOST = /(?:greenhouse\.io|lever\.co|ashbyhq\.com)$/;

const TITLE_SWAPS: readonly (readonly [RegExp, string])[] = [
  [/front-end|front end/g, "frontend"],
  [/back-end|back end/g, "backend"],
  [/full-stack|fullstack/g, "full stack"],
];
const WORD_SWAPS: ReadonlyMap<string, readonly string[]> = new Map([
  ["sr", ["senior"]],
  ["jr", ["junior"]],
  ["swe", ["software", "engineer"]],
]);
const LEFT_OUT_WORDS: ReadonlySet<string> = new Set(
  "remote hybrid onsite us usa united states the a of and for in to".split(" "),
);

function wordsOf(text: string): string[] {
  return text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("&", " and ")
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");
}

function companyForms(name: string): string[] {
  const words = wordsOf(name);
  return [
    words,
    words.filter((word) => word !== "and"),
    words.filter((word) => !COMPANY_FORM_WORDS.has(word)),
  ]
    .map((kept) => kept.join(""))
    .filter((form) => form !== "");
}

// The board's account in the row's link, the first part of its path.
function accountForms(address: string): string[] {
  const { hostname, pathname } = new URL(address);
  const account = (pathname.split("/")[1] ?? "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/g, "");
  return ACCOUNT_HOST.test(hostname) && account !== "" ? [account] : [];
}

function isSameForm(first: string, second: string): boolean {
  return (
    first === second ||
    (Math.min(first.length, second.length) >= SHORTEST_BEGINNING &&
      (first.startsWith(second) || second.startsWith(first)))
  );
}

// The row's link must be a web address.
export function isSameCompany(
  company: string,
  row: Pick<ListedJob, "company" | "url">,
): boolean {
  const rowForms = [...companyForms(row.company), ...accountForms(row.url)];
  return companyForms(company).some((form) =>
    rowForms.some((rowForm) => isSameForm(form, rowForm)),
  );
}

// The title's words, each once and in one order. Empty for a title with none.
function titleKeyOf(title: string): string {
  const swapped = TITLE_SWAPS.reduce(
    (text, [sought, replacement]) => text.replaceAll(sought, replacement),
    title.toLowerCase(),
  );
  const words = wordsOf(swapped)
    .flatMap((word) => WORD_SWAPS.get(word) ?? [word])
    .filter((word) => !LEFT_OUT_WORDS.has(word));
  return [...new Set(words)].toSorted().join(" ");
}

export function isSameTitle(first: string, second: string): boolean {
  const key = titleKeyOf(first);
  return key !== "" && key === titleKeyOf(second);
}

export type WantedJob = {
  readonly company: string;
  readonly title: string;
};

export type SameJobRow = ListedJob & {
  // An ISO 8601 UTC time, undefined for a row that gives none.
  readonly firstSeenAt: string | undefined;
};

type Search<Job> = { readonly wanted: Job; readonly rows: SameJobRow[] };

// Under each wanted title's key, so that a row's title is worked out once.
type Searches<Job> = ReadonlyMap<string, readonly Search<Job>[]>;

// The cheap checks come first: the collection has about a million rows.
function addRow<Job extends WantedJob>(
  row: unknown,
  searches: Searches<Job>,
  home: Home | undefined,
): void {
  if (!isObject(row) || !isOfReadBoard(row)) {
    return;
  }
  const job = namedJobOf(row);
  const sameTitled = job && searches.get(titleKeyOf(job.title));
  if (job === undefined || sameTitled === undefined) {
    return;
  }
  const locationText = trimmedText(row.location);
  if (
    jobLinkOf(job.url, job.company) === undefined ||
    isElsewhere(locationText, home)
  ) {
    return;
  }
  for (const { wanted, rows } of sameTitled) {
    if (isSameCompany(wanted.company, job)) {
      rows.push({
        ...job,
        locationText,
        firstSeenAt: momentOf(row.first_seen),
      });
    }
  }
}

// One pass over the collection, which gives each wanted job the rows that fit
// it. It throws what readCollection throws.
export async function findSameJobs<Job extends WantedJob>(
  client: CompanyBoardClient,
  {
    now,
    country,
    wanted,
  }: {
    readonly now: Date;
    // Undefined with no home, which keeps every place.
    readonly country: HomeCountry | undefined;
    readonly wanted: readonly Job[];
  },
): Promise<readonly Search<Job>[]> {
  const found: Search<Job>[] = wanted.map((job) => ({ wanted: job, rows: [] }));
  const searches = Map.groupBy(
    found.filter(({ wanted: job }) => titleKeyOf(job.title) !== ""),
    ({ wanted: job }) => titleKeyOf(job.title),
  );
  const home = homeOf(country);
  for await (const row of readCollection(client, now)) {
    addRow(row, searches, home);
  }
  return found;
}
