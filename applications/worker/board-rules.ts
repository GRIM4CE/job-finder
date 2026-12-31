// What the tasks of the job boards share: whether there is anyone to check a
// board for, and the pay rule, which runs on a board's job before it is added.
import type { BoardSalary } from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import { picksOf } from "@job-finder/database/profile-picks";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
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
