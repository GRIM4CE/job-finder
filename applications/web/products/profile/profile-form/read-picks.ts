import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { withEntry } from "@job-finder/utilities/entry-list";
import { readFormText } from "../../../request/read-form-text";

// The same rules as the field's, so an entry it never sends is never saved.
function entriesOf(
  formData: FormData,
  key: keyof ProfilePicks,
): readonly string[] {
  const none: readonly string[] = [];
  return formData
    .getAll(key)
    .reduce((entries, value) => withEntry(entries, readFormText(value)), none);
}

export function readPicks(formData: FormData): ProfilePicks {
  return {
    rolesWanted: entriesOf(formData, "rolesWanted"),
    rolesRuledOut: entriesOf(formData, "rolesRuledOut"),
    industriesPreferred: entriesOf(formData, "industriesPreferred"),
    industriesRuledOut: entriesOf(formData, "industriesRuledOut"),
    technologiesWanted: entriesOf(formData, "technologiesWanted"),
    technologiesRuledOut: entriesOf(formData, "technologiesRuledOut"),
  };
}
