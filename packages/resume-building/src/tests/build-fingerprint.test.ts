import type {
  TechnologyPair,
  TermSwap,
} from "@job-finder/posting-reading/technology-match";
import { expect, test } from "vitest";
import { buildFingerprintOf } from "../build-fingerprint.ts";

const VUE_PAIR: TechnologyPair = {
  technology: "React",
  countsFor: "Vue",
  strength: "close",
  isBothWays: true,
};
const SVELTE_PAIR: TechnologyPair = {
  technology: "React",
  countsFor: "Svelte",
  strength: "close",
  isBothWays: false,
};
const KUBERNETES: TermSwap = { term: "K8s", equalTerm: "Kubernetes" };
const TYPESCRIPT: TermSwap = { term: "TS", equalTerm: "TypeScript" };

const RULES = {
  pairs: [VUE_PAIR, SVELTE_PAIR],
  swaps: [KUBERNETES, TYPESCRIPT],
};

test("is the same for the same pairs and swaps in another order", () => {
  const reordered = {
    pairs: [SVELTE_PAIR, VUE_PAIR],
    swaps: [TYPESCRIPT, KUBERNETES],
  };

  expect(buildFingerprintOf(RULES)).toMatch(/^[0-9a-f]{64}$/);
  expect(buildFingerprintOf(reordered)).toBe(buildFingerprintOf(RULES));
});

test.each([
  [
    "a pair's strength changes",
    {
      ...RULES,
      pairs: [{ ...VUE_PAIR, strength: "proof" as const }, SVELTE_PAIR],
    },
  ],
  [
    "a pair is turned one way",
    { ...RULES, pairs: [{ ...VUE_PAIR, isBothWays: false }, SVELTE_PAIR] },
  ],
  ["a pair is gone", { ...RULES, pairs: [VUE_PAIR] }],
  [
    "a swap holds another term",
    { ...RULES, swaps: [KUBERNETES, { ...TYPESCRIPT, term: "ts" }] },
  ],
  ["a swap is gone", { ...RULES, swaps: [KUBERNETES] }],
])("is another value when %s", (_change, changed) => {
  expect(buildFingerprintOf(changed)).not.toBe(buildFingerprintOf(RULES));
});
