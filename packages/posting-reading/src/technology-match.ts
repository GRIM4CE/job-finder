import type { Database } from "@job-finder/database/database-connection";
import {
  listTechnologyPairs,
  listTermSwaps,
  type TechnologyPairRow,
  type TermSwapRow,
} from "@job-finder/database/technology-rule-queries";

export type TechnologyPair = {
  // What the owner has, and what a posting asks for that it counts for.
  readonly technology: string;
  readonly countsFor: string;
  readonly strength: "proof" | "close";
  // Never set on a proof pair.
  readonly isBothWays: boolean;
};

// Two spellings of one thing.
export type TermSwap = {
  readonly term: string;
  readonly equalTerm: string;
};

export type TechnologyRules = {
  readonly pairs: readonly TechnologyPair[];
  readonly swaps: readonly TermSwap[];
};

// The stored pairs and swaps as matchTechnology reads them.
export function technologyRulesOf(
  pairRows: readonly TechnologyPairRow[],
  swapRows: readonly TermSwapRow[] = [],
): TechnologyRules {
  return {
    pairs: pairRows.map((row) => ({
      technology: row.technology,
      countsFor: row.counts_for,
      strength: row.strength,
      isBothWays: row.is_both_ways === 1,
    })),
    swaps: swapRows.map((row) => ({
      term: row.term,
      equalTerm: row.equal_term,
    })),
  };
}

// The pairs and swaps as they are now.
export function readTechnologyRules(database: Database): TechnologyRules {
  return technologyRulesOf(
    listTechnologyPairs(database),
    listTermSwaps(database),
  );
}

export type TechnologyMatch = "full" | "soft" | "none";

// ".js" or " js" in any case, or "JS" in capitals, with two characters before.
const SCRIPT_ENDING = /(?<=.{2})(?:[. ][Jj][Ss]|JS)$/;
const SEPARATORS = /[\s./-]/g;

// "Node.js", "NodeJS" and "Node" are one; "C", "C++" and "C#" are three.
function comparedName(name: string): string {
  return name
    .replace(SCRIPT_ENDING, "")
    .toLowerCase()
    .replaceAll(SEPARATORS, "");
}

// The letter case of a swap's spelling says nothing, so it is compared both as
// all lowercase and as all capitals, which differ by the "JS" ending.
function keysOf(spelling: string): string[] {
  return [spelling.toLowerCase(), spelling.toUpperCase()].map(comparedName);
}

type JoinedNames = ReadonlyMap<string, string>;

const JOINED_NAMES = new WeakMap<readonly TermSwap[], JoinedNames>();

// For each name a swap holds, the one that stands for all that are joined to it.
function joinedNamesOf(swaps: readonly TermSwap[]): JoinedNames {
  const known = JOINED_NAMES.get(swaps);
  if (known !== undefined) {
    return known;
  }
  let groups: ReadonlySet<string>[] = [];
  for (const { term, equalTerm } of swaps) {
    const keys = [...keysOf(term), ...keysOf(equalTerm)];
    const touched = groups.filter((group) => keys.some((k) => group.has(k)));
    groups = [
      ...groups.filter((group) => !touched.includes(group)),
      new Set([...touched.flatMap((group) => [...group]), ...keys]),
    ];
  }
  const joined = new Map(
    groups.flatMap((group) => {
      const [first] = group;
      return [...group].map((name) => [name, first] as const);
    }),
  );
  JOINED_NAMES.set(swaps, joined);
  return joined;
}

// The same for any two names that are one technology, with no pair read.
export function joinedNameOf(name: string, swaps: readonly TermSwap[]): string {
  const compared = comparedName(name);
  return joinedNamesOf(swaps).get(compared) ?? compared;
}

// Whether two names are one technology, with no pair read.
export function isSameTechnology(
  first: string,
  second: string,
  swaps: readonly TermSwap[],
): boolean {
  return joinedNameOf(first, swaps) === joinedNameOf(second, swaps);
}

// Every spelling a swap holds, as it was typed.
export function swappedSpellingsOf(swaps: readonly TermSwap[]): string[] {
  return swaps.flatMap(({ term, equalTerm }) => [term, equalTerm]);
}

// The name and each spelling of it that a swap holds, each once.
export function spellingsOf(
  name: string,
  swaps: readonly TermSwap[],
): string[] {
  const swapped = swappedSpellingsOf(swaps).filter((spelling) =>
    isSameTechnology(spelling, name, swaps),
  );
  return [...new Set([name, ...swapped])];
}

function hasPair(
  owned: readonly string[],
  asked: string,
  { pairs, swaps }: TechnologyRules,
  strength: TechnologyPair["strength"],
): boolean {
  const isOwned = (name: string) =>
    owned.some((known) => isSameTechnology(known, name, swaps));
  const isAsked = (name: string) => isSameTechnology(name, asked, swaps);
  return pairs.some(
    (pair) =>
      pair.strength === strength &&
      ((isOwned(pair.technology) && isAsked(pair.countsFor)) ||
        (pair.isBothWays &&
          isOwned(pair.countsFor) &&
          isAsked(pair.technology))),
  );
}

// Only full counts as covered (record 0138).
export function matchTechnology(
  owned: readonly string[],
  asked: string,
  rules: TechnologyRules,
): TechnologyMatch {
  if (
    owned.some((known) => isSameTechnology(known, asked, rules.swaps)) ||
    hasPair(owned, asked, rules, "proof")
  ) {
    return "full";
  }
  return hasPair(owned, asked, rules, "close") ? "soft" : "none";
}
