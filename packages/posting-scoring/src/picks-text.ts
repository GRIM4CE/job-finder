import type { ProfilePicks } from "@job-finder/database/profile-picks";

const HEADING = "WHAT THE OWNER WANTS, picked by the owner";

// The score's line for each list, in the order they are sent.
const LINES: readonly (readonly [keyof ProfilePicks, string])[] = [
  ["rolesWanted", "Kinds of role wanted"],
  ["rolesRuledOut", "Kinds of role that rule a job out"],
  ["industriesPreferred", "Industries preferred"],
  ["industriesRuledOut", "Industries that rule a job out"],
  ["technologiesWanted", "Technologies wanted"],
  [
    "technologiesRuledOut",
    "Technologies that rule a job out when the work is mainly in them",
  ],
];

// Empty, heading and all, when no list has an entry.
export function picksText(picks: ProfilePicks): string {
  const lines = LINES.flatMap(([key, label]) =>
    picks[key].length === 0 ? [] : [`${label}: ${picks[key].join("; ")}`],
  );
  return lines.length === 0 ? "" : [HEADING, "", ...lines].join("\n");
}
