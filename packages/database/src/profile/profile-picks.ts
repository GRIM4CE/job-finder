import type { ProfileVersionRow } from "./profile-version-queries.ts";

// Each list keeps the order the owner added its entries in.
export type ProfilePicks = {
  readonly rolesWanted: readonly string[];
  readonly rolesRuledOut: readonly string[];
  readonly industriesPreferred: readonly string[];
  readonly industriesRuledOut: readonly string[];
  readonly technologiesWanted: readonly string[];
  readonly technologiesRuledOut: readonly string[];
  // Optional, so that a version saved before them can still be read.
  readonly levelsWanted?: readonly string[];
  // From 0, which is remote only, to 5.
  readonly mostOfficeDays?: number;
  readonly targetSalaryCents?: number;
};

// The keys that hold a list of entries.
export type PickListKey = Exclude<
  keyof ProfilePicks,
  "mostOfficeDays" | "targetSalaryCents"
>;

// Undefined for a version saved before picks were kept.
export function picksOf(
  version: Pick<ProfileVersionRow, "picks">,
): ProfilePicks | undefined {
  return version.picks === null
    ? undefined
    : (JSON.parse(version.picks) as ProfilePicks);
}
