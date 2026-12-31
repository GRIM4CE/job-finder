import type { ProfileVersionRow } from "./profile-version-queries.ts";

// Each list keeps the order the owner added its entries in.
export type ProfilePicks = {
  readonly rolesWanted: readonly string[];
  readonly rolesRuledOut: readonly string[];
  readonly industriesPreferred: readonly string[];
  readonly industriesRuledOut: readonly string[];
  readonly technologiesWanted: readonly string[];
  readonly technologiesRuledOut: readonly string[];
};

// Undefined for a version saved before picks were kept.
export function picksOf(
  version: Pick<ProfileVersionRow, "picks">,
): ProfilePicks | undefined {
  return version.picks === null
    ? undefined
    : (JSON.parse(version.picks) as ProfilePicks);
}
