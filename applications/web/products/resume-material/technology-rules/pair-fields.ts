import {
  isSameTechnology,
  type TechnologyPair,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { type Refusal, unusableFieldsOf } from "./rule-fields.ts";

// What an add row says about its two names.
const RELATIONS = {
  proof: { strength: "proof", isBothWays: false },
  "one-way": { strength: "close", isBothWays: false },
  "both-ways": { strength: "close", isBothWays: true },
} as const;

export type Relation = keyof typeof RELATIONS;

export type TypedPair = {
  readonly technology: string;
  readonly countsFor: string;
  readonly relation: Relation;
};

export type NameFieldKey = "technology" | "countsFor";

export type PairReading =
  | { readonly isRefused: false; readonly pair: TechnologyPair }
  | ({ readonly isRefused: true } & Refusal<NameFieldKey>);

const BOTH_FIELDS: readonly NameFieldKey[] = ["technology", "countsFor"];

export function isRelation(value: string): value is Relation {
  return Object.hasOwn(RELATIONS, value);
}

// From what the owner has to what is asked for, and back for one of both ways.
function directionsOf({
  technology,
  countsFor,
  isBothWays,
}: TechnologyPair): (readonly [string, string])[] {
  const forward = [technology, countsFor] as const;
  return isBothWays ? [forward, [countsFor, technology]] : [forward];
}

function isAlreadySaid(
  pair: TechnologyPair,
  { pairs, swaps }: TechnologyRules,
): boolean {
  const said = pairs.flatMap(directionsOf);
  return directionsOf(pair).some(([from, to]) =>
    said.some(
      ([otherFrom, otherTo]) =>
        isSameTechnology(from, otherFrom, swaps) &&
        isSameTechnology(to, otherTo, swaps),
    ),
  );
}

function refusalOf(
  pair: TechnologyPair,
  rules: TechnologyRules,
): Refusal<NameFieldKey> | undefined {
  const unusable = unusableFieldsOf(pair, BOTH_FIELDS);
  if (unusable.length > 0) {
    const refusal = "Enter both technologies, each up to 60 characters.";
    return { refusal, faulty: unusable };
  }
  if (isSameTechnology(pair.technology, pair.countsFor, rules.swaps)) {
    return {
      refusal: "Enter two different technologies.",
      faulty: BOTH_FIELDS,
    };
  }
  return isAlreadySaid(pair, rules)
    ? { refusal: "That pair is already here.", faulty: BOTH_FIELDS }
    : undefined;
}

// The pair to add beside those that are there, the names trimmed, or why it is
// not added.
export function readPairFields(
  typed: TypedPair,
  rules: TechnologyRules,
): PairReading {
  const pair = {
    technology: typed.technology.trim(),
    countsFor: typed.countsFor.trim(),
    ...RELATIONS[typed.relation],
  };
  const refused = refusalOf(pair, rules);
  return refused === undefined
    ? { isRefused: false, pair }
    : { isRefused: true, ...refused };
}
