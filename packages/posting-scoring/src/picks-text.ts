import type {
  PickListKey,
  ProfilePicks,
} from "@job-finder/database/profile-picks";
import { amountText } from "@job-finder/utilities/salary-text";

const HEADING = "WHAT THE OWNER WANTS, picked by the owner";

// The score's line for each list, in the order they are sent.
const LINES: readonly (readonly [PickListKey, string])[] = [
  ["rolesWanted", "Kinds of role wanted"],
  ["rolesRuledOut", "Kinds of role that rule a job out"],
  ["levelsWanted", "Level wanted"],
  ["industriesPreferred", "Industries preferred"],
  ["industriesRuledOut", "Industries that rule a job out"],
  ["technologiesWanted", "Technologies wanted"],
  [
    "technologiesRuledOut",
    "Technologies that rule a job out when the work is mainly in them",
  ],
];

function officeDaysLine(days: number | undefined): string[] {
  return days === undefined
    ? []
    : [`Most office days a week: ${String(days)}. More rules a job out.`];
}

// The minimum it speaks of follows the picks in what scoring is sent.
function targetSalaryLine(cents: number | undefined): string[] {
  return cents === undefined
    ? []
    : [
        `Yearly salary the owner is looking for: $${amountText(cents)}. A job that pays less, but at least the minimum below, is still open to them.`,
      ];
}

// Empty, heading and all, when there is no line.
export function picksText(picks: ProfilePicks): string {
  const listLines = LINES.flatMap(([key, label]) => {
    const entries = picks[key] ?? [];
    return entries.length === 0 ? [] : [`${label}: ${entries.join("; ")}`];
  });
  const lines = [
    ...listLines,
    ...officeDaysLine(picks.mostOfficeDays),
    ...targetSalaryLine(picks.targetSalaryCents),
  ];
  return lines.length === 0 ? "" : [HEADING, "", ...lines].join("\n");
}
