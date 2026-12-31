import {
  isSameTechnology,
  type TermSwap,
} from "@job-finder/posting-reading/technology-match";
import { type Refusal, unusableFieldsOf } from "./rule-fields.ts";

export type SwapFieldKey = keyof TermSwap;

export type SwapReading =
  | { readonly isRefused: false; readonly swap: TermSwap }
  | ({ readonly isRefused: true } & Refusal<SwapFieldKey>);

const BOTH_FIELDS: readonly SwapFieldKey[] = ["term", "equalTerm"];

// The same whatever the letter case. "React" and "React.js" are two spellings.
function isSameSpelling(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

function isAlreadySaid(
  { term, equalTerm }: TermSwap,
  swaps: readonly TermSwap[],
): boolean {
  return swaps.some(
    (swap) =>
      (isSameSpelling(swap.term, term) &&
        isSameSpelling(swap.equalTerm, equalTerm)) ||
      (isSameSpelling(swap.term, equalTerm) &&
        isSameSpelling(swap.equalTerm, term)),
  );
}

function refusalOf(
  swap: TermSwap,
  swaps: readonly TermSwap[],
): Refusal<SwapFieldKey> | undefined {
  const unusable = unusableFieldsOf(swap, BOTH_FIELDS);
  if (unusable.length > 0) {
    const refusal = "Enter both spellings, each up to 60 characters.";
    return { refusal, faulty: unusable };
  }
  if (isSameSpelling(swap.term, swap.equalTerm)) {
    return { refusal: "Enter two different spellings.", faulty: BOTH_FIELDS };
  }
  if (isAlreadySaid(swap, swaps)) {
    return { refusal: "That swap is already here.", faulty: BOTH_FIELDS };
  }
  return isSameTechnology("Vue", "Vue 3", [...swaps, swap])
    ? { refusal: "Vue 3 and Vue are different things.", faulty: BOTH_FIELDS }
    : undefined;
}

// The swap to add beside those that are there, the spellings trimmed, or why it
// is not added.
export function readSwapFields(
  typed: TermSwap,
  swaps: readonly TermSwap[],
): SwapReading {
  const swap = {
    term: typed.term.trim(),
    equalTerm: typed.equalTerm.trim(),
  };
  const refused = refusalOf(swap, swaps);
  return refused === undefined
    ? { isRefused: false, swap }
    : { isRefused: true, ...refused };
}
