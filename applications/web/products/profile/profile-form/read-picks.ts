import type {
  PickListKey,
  ProfilePicks,
} from "@job-finder/database/profile-picks";
import { withEntry } from "@job-finder/utilities/entry-list";
import { readFormText } from "../../../request/read-form-text";
import { readMinimumSalary } from "./read-minimum-salary";

const MOST_OFFICE_DAYS = 5;

// The field's options and the server's reading are both built from this. 0 is
// remote only.
export const OFFICE_DAY_VALUES: readonly number[] = Array.from(
  { length: MOST_OFFICE_DAYS + 1 },
  (_value, days) => days,
);

// The same rules as the field's, so an entry it never sends is never saved.
function entriesOf(formData: FormData, key: PickListKey): readonly string[] {
  const none: readonly string[] = [];
  return formData
    .getAll(key)
    .reduce((entries, value) => withEntry(entries, readFormText(value)), none);
}

// The keys that are not lists, and the levels, are left out when there is none.
function optionalPicks(formData: FormData): Partial<ProfilePicks> {
  const levels = entriesOf(formData, "levelsWanted");
  const days = readFormText(formData.get("mostOfficeDays"));
  const mostOfficeDays = OFFICE_DAY_VALUES.find(
    (each) => String(each) === days,
  );
  const salary = readMinimumSalary(readFormText(formData.get("targetSalary")));
  const cents = salary.isRefused ? undefined : salary.cents;
  return {
    ...(levels.length === 0 ? {} : { levelsWanted: levels }),
    ...(mostOfficeDays === undefined ? {} : { mostOfficeDays }),
    ...(cents === undefined ? {} : { targetSalaryCents: cents }),
  };
}

export function readPicks(formData: FormData): ProfilePicks {
  return {
    rolesWanted: entriesOf(formData, "rolesWanted"),
    rolesRuledOut: entriesOf(formData, "rolesRuledOut"),
    industriesPreferred: entriesOf(formData, "industriesPreferred"),
    industriesRuledOut: entriesOf(formData, "industriesRuledOut"),
    technologiesWanted: entriesOf(formData, "technologiesWanted"),
    technologiesRuledOut: entriesOf(formData, "technologiesRuledOut"),
    ...optionalPicks(formData),
  };
}
