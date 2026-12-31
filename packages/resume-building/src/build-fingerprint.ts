// What a build is made from besides the bank copy and the phone number, so that
// a change can be told (record 0148).
import { createHash } from "node:crypto";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";

// Raise it by one in a pull request that changes what a build gives for the same
// input: in the picker, the wording, the content or the PDF's layout.
export const PICKING_RULES_VERSION = 6;

// Each row as its JSON, in one order whatever order the rows were added in.
function sortedRows(
  rows: readonly (readonly (string | boolean)[])[],
): string[] {
  return rows.map((row) => JSON.stringify(row)).toSorted();
}

export function buildFingerprintOf({ pairs, swaps }: TechnologyRules): string {
  const pairRows = pairs.map(
    ({ technology, countsFor, strength, isBothWays }) => [
      technology,
      countsFor,
      strength,
      isBothWays,
    ],
  );
  const swapRows = swaps.map(({ term, equalTerm }) => [term, equalTerm]);
  const made = [
    PICKING_RULES_VERSION,
    sortedRows(pairRows),
    sortedRows(swapRows),
  ];
  return createHash("sha256").update(JSON.stringify(made)).digest("hex");
}
