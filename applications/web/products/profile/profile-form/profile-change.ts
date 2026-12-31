import { type ProfilePicks, picksOf } from "@job-finder/database/profile-picks";
import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";

export type ProfileValues = {
  readonly body: string;
  readonly minimumSalaryCents: number | undefined;
  readonly picks: ProfilePicks;
};

const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

function withLineFeeds(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

// The same entries in another order are another profile.
function hasSamePicks(saved: ProfilePicks, next: ProfilePicks): boolean {
  return (Object.keys(NO_PICKS) as (keyof ProfilePicks)[]).every(
    (key) => JSON.stringify(saved[key]) === JSON.stringify(next[key]),
  );
}

function isEmpty(values: ProfileValues): boolean {
  return (
    values.body === "" &&
    values.minimumSalaryCents === undefined &&
    hasSamePicks(NO_PICKS, values.picks)
  );
}

function isSameAsSaved(saved: ProfileVersionRow, next: ProfileValues): boolean {
  return (
    withLineFeeds(saved.body) === withLineFeeds(next.body) &&
    saved.minimum_salary_cents === (next.minimumSalaryCents ?? null) &&
    hasSamePicks(picksOf(saved) ?? NO_PICKS, next.picks)
  );
}

export function isProfileUnchanged(
  latest: ProfileVersionRow | undefined,
  next: ProfileValues,
): boolean {
  return latest === undefined ? isEmpty(next) : isSameAsSaved(latest, next);
}
