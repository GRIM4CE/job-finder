// The words of a built resume, made from the lines picked for its page, the
// bank and the save read.
import type { PostingRead } from "@job-finder/database/deep-read-queries";
import type {
  ResumeContent as StoredResumeContent,
  ResumeHeader,
} from "@job-finder/database/resume-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import {
  swappedSpellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { isFilled, trimmedText } from "@job-finder/utilities/text-checks";
import {
  bankEntriesOf,
  companyLineOf,
  latestStartFirst,
} from "./bank-entries.ts";
import { tagsOf } from "./bullet-line.ts";
import { wordsOf } from "./bullet-wording.ts";
import type { PickGrade } from "./grade-bullets.ts";
import type { PickedBullet } from "./pick-bullets.ts";
import { skillNamesOf } from "./skill-names.ts";
import {
  descriptionOf,
  openingFactsOf,
  type SummaryInput,
  summaryOf,
} from "./summary-lines.ts";

export type ResumeContent = StoredResumeContent;

export type ContentInput = {
  readonly bank: ResumeBank;
  // The rows of the page, each with its wording's id.
  readonly picked: readonly (PickedBullet & {
    readonly bankBulletId: number;
  })[];
  // The save read's row and asks, and the rules and grades its matches were
  // made with.
  readonly read: PostingRead;
  readonly rules: TechnologyRules;
  readonly grades: readonly PickGrade[];
};

type Job = ResumeBank["work"][number];

// An address is shown without its scheme.
const SECURE_SCHEME = /^https:\/\//i;

// The values the bank holds, trimmed.
function held(values: readonly (string | undefined)[]): string[] {
  return values.flatMap((value) => trimmedText(value) ?? []);
}

function headerOf({ owner = {}, location }: ResumeBank): ResumeHeader {
  const addresses = [
    owner.url,
    ...(owner.profiles ?? []).map(({ url }) => url),
  ];
  const links = [
    ...held([owner.email]),
    ...held(addresses).map((address) => address.replace(SECURE_SCHEME, "")),
  ];
  return {
    name: trimmedText(owner.name),
    place: trimmedText(held([location.city, location.region]).join(", ")),
    // An address the bank holds twice is shown once.
    links: [...new Set(links)],
  };
}

// The read's title, or else the position of the latest job. Empty with neither.
function titleOf({ work }: ResumeBank, { latest }: PostingRead): string {
  const dated = work.filter(({ startDate }) => isFilled(startDate));
  return latest.clean_title ?? latestStartFirst(dated).at(0)?.position ?? "";
}

// One line for each job of the bank with no bullet on the page, without dates.
function earlierRolesOf(
  work: readonly Job[],
  writtenIds: ReadonlySet<string>,
): ResumeContent["earlierRoles"] {
  return latestStartFirst(work.filter(({ id }) => !writtenIds.has(id))).map(
    (job) => ({ role: job.position, company: companyLineOf(job) }),
  );
}

function educationOf({ education }: ResumeBank): readonly string[] {
  return education
    .map(({ studyType, area, institution, location }) =>
      held([studyType, area, institution, location]).join(", "),
    )
    .filter(isFilled);
}

// The entries of the bank with their lines on the page. A job or project with
// none is left out. The spellings are those the swaps hold.
function entriesOf(
  input: SummaryInput,
  page: ContentInput["picked"],
  spellings: readonly string[],
) {
  const entries = bankEntriesOf(input.bank).map(
    ({ key, isJob, heading, company, dates, bullets }) => {
      const rows = page
        .filter((row) => row.entryKey === key)
        .toSorted((first, second) => first.position - second.position);
      // A line has a row for each of its asks, and is written once.
      const lines = new Map(
        rows.map((row) => [row.bankBulletId, row] as const),
      );
      return {
        key,
        isJob,
        entry: {
          heading,
          dates,
          company,
          description: isJob ? descriptionOf(input, key) : undefined,
          lines: [...lines.values()].map((row) => {
            const bullet = bullets.find(({ id }) => id === row.bulletKey);
            const tags = bullet === undefined ? [] : tagsOf(bullet);
            return {
              bankBulletId: row.bankBulletId,
              text: wordsOf(bullet?.text ?? "", row.tweaks, tags, spellings),
            };
          }),
        },
      };
    },
  );
  return entries.filter(({ entry }) => entry.lines.length > 0);
}

function summaryWithOpening(input: SummaryInput): ResumeContent["summary"] {
  return { text: summaryOf(input), opening: openingFactsOf(input) };
}

export function resumeContentOf({
  bank,
  picked,
  read,
  rules,
  grades,
}: ContentInput): ResumeContent {
  const page = picked.filter(({ placement }) => placement === "page");
  const spellings = swappedSpellingsOf(rules.swaps);
  const title = titleOf(bank, read);
  const pageIds = new Set(page.map(({ bulletKey }) => bulletKey));
  const input = { bank, read, rules, grades, pageIds, title };
  const written = entriesOf(input, page, spellings);
  const jobs = written.filter(({ isJob }) => isJob);
  return {
    header: headerOf(bank),
    title,
    summary: summaryWithOpening(input),
    jobs: jobs.map(({ entry }) => entry),
    projects: written.filter(({ isJob }) => !isJob).map(({ entry }) => entry),
    earlierRoles: earlierRolesOf(
      bank.work,
      new Set(jobs.map(({ key }) => key)),
    ),
    skillGroups: skillNamesOf(bank, read.asks, rules, pageIds).groups,
    education: educationOf(bank),
    ...(spellings.length === 0 ? {} : { swappedSpellings: spellings }),
  };
}
