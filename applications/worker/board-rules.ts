// What the tasks of the job boards share: whether there is anyone to check a
// board for, the owner's home country, and the pay rule for a board's job.
import type { BoardSalary } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import { ownerHomeOf } from "@job-finder/portfolio-client/owner-home";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { checkSalary } from "@job-finder/posting-filter/salary-rule";

// Undefined when there is nothing to search for, or nobody to sort what a check
// finds.
export function findBoardSearch(database: Database) {
  const profile = findLatestProfileVersion(database);
  const picks = profile === undefined ? undefined : picksOf(profile);
  const bank = readNewestBank(database);
  if (picks === undefined || bank === undefined) {
    return undefined;
  }
  const entries = [...picks.rolesWanted, ...picks.technologiesWanted];
  return entries.length === 0 ? undefined : { entries, bank };
}

// Undefined with no bank or no country in it, which leaves out no place.
export function homeCountryOf(bank: ResumeBank | undefined) {
  const { country } = ownerHomeOf(bank);
  return bank === undefined || country === undefined
    ? undefined
    : { code: bank.location.countryCode.trim(), name: country };
}

type BoardPay = {
  readonly locationText: string | undefined;
  readonly salary: BoardSalary | undefined;
  readonly description: string | undefined;
};

export function isPaidTooLittle(
  { locationText, salary, description }: BoardPay,
  profile: ProfileVersionRow | undefined,
): boolean {
  const details = {
    isOpen: true,
    locationText,
    salary,
    description,
    industry: undefined,
    postedAt: undefined,
  };
  return checkSalary(details, profile).outcome === "filtered";
}
