import { type ProfilePicks, picksOf } from "@job-finder/database/profile-picks";
import type { ProfileVersionRow } from "@job-finder/database/profile-version-queries";

export type ProfileValues = {
  readonly minimumSalaryCents: number | undefined;
  readonly picks: ProfilePicks;
};

// Every key, so that none is left out of the comparison. A version saved before
// a key was kept counts as holding this.
const NO_PICKS = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
  levelsWanted: [],
  mostOfficeDays: undefined,
  targetSalaryCents: undefined,
} satisfies ProfilePicks & Record<keyof ProfilePicks, unknown>;

// The same entries in another order are another profile.
function hasSamePicks(saved: ProfilePicks, next: ProfilePicks): boolean {
  return (Object.keys(NO_PICKS) as (keyof ProfilePicks)[]).every(
    (key) =>
      JSON.stringify(saved[key] ?? NO_PICKS[key]) ===
      JSON.stringify(next[key] ?? NO_PICKS[key]),
  );
}

function isEmpty(values: ProfileValues): boolean {
  return (
    values.minimumSalaryCents === undefined &&
    hasSamePicks(NO_PICKS, values.picks)
  );
}

// The text of an old version is not compared: the form no longer holds it.
function isSameAsSaved(saved: ProfileVersionRow, next: ProfileValues): boolean {
  return (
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
