// What the Suggested roles card shows, from what is stored and what the form
// holds.
import type { NewSuggestedRole } from "@job-finder/database/suggested-role-queries";

export type RoleFacts = {
  readonly hasBank: boolean;
  // The newest profile version's.
  readonly hasPicks: boolean;
  // Those of the newest bank copy, the best fit first.
  readonly suggested: readonly NewSuggestedRole[];
  readonly dismissed: readonly string[];
  // Queued or running.
  readonly isTaskOpen: boolean;
};

export type RoleCard =
  | { readonly kind: "absent" }
  | { readonly kind: "looking" }
  | { readonly kind: "failed" }
  | { readonly kind: "roles"; readonly roles: readonly NewSuggestedRole[] };

// inForm is what Want and Rule out hold as the form stands, saved or not.
export function roleCardOf(
  facts: RoleFacts,
  inForm: readonly string[],
): RoleCard {
  if (!facts.hasBank || !facts.hasPicks) {
    return { kind: "absent" };
  }
  if (facts.suggested.length === 0) {
    return { kind: facts.isTaskOpen ? "looking" : "failed" };
  }
  const taken = new Set(
    [...facts.dismissed, ...inForm].map((name) => name.toLowerCase()),
  );
  const roles = facts.suggested.filter(
    ({ name }) => !taken.has(name.toLowerCase()),
  );
  return roles.length === 0 ? { kind: "absent" } : { kind: "roles", roles };
}
