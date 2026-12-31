import type { TermSwap } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { readSwapFields } from "../swap-fields.ts";

const EMPTY = "Enter both spellings, each up to 60 characters.";
const SAME = "Enter two different spellings.";
const HERE = "That swap is already here.";
const VUE = "Vue 3 and Vue are different things.";
const LONGEST = "n".repeat(60);
const FIRST = ["term"];
const SECOND = ["equalTerm"];
const BOTH = ["term", "equalTerm"];

const swapOf = (term: string, equalTerm: string): TermSwap => ({
  term,
  equalTerm,
});

function read(
  term: string,
  equalTerm: string,
  there: readonly TermSwap[] = [],
) {
  return readSwapFields(swapOf(term, equalTerm), there);
}

describe("an add that is refused", () => {
  test.each([
    ["the first field is empty", "", "Kubernetes", EMPTY, FIRST],
    ["the second field is empty", "K8s", "", EMPTY, SECOND],
    ["a field holds only spaces", "K8s", "   ", EMPTY, SECOND],
    ["both fields are empty", "", "", EMPTY, BOTH],
    ["the first term is over 60", `${LONGEST}n`, "K8s", EMPTY, FIRST],
    ["the second term is over 60", "K8s", `${LONGEST}n`, EMPTY, SECOND],
    ["both are one text", "React", "React", SAME, BOTH],
    ["both differ in letter case", "Postgresql", "PostgreSQL", SAME, BOTH],
    ["both differ in spaces at the ends", " React ", "react", SAME, BOTH],
    ["Vue 3 is said to be Vue", "Vue 3", "Vue", VUE, BOTH],
    ["Vue is said to be Vue3", "vue", "Vue3", VUE, BOTH],
    ["Vue 3 is said to be Vue.js", "Vue 3", "Vue.js", VUE, BOTH],
    ["Vue 3 is said to be VueJS", "Vue 3", "VueJS", VUE, BOTH],
    ["Vue 3 is said to be Vuejs, which is VueJS", "Vue 3", "Vuejs", VUE, BOTH],
  ])("when %s", (_name, term, equalTerm, refusal, faulty) => {
    expect(read(term, equalTerm)).toEqual({
      isRefused: true,
      refusal,
      faulty,
    });
  });

  test.each([
    ["the same row", "K8s", "Kubernetes"],
    ["the other order", "Kubernetes", "K8s"],
    ["another letter case", "k8S", "KUBERNETES"],
  ])("when the two are in one row already: %s", (_name, term, equalTerm) => {
    const there = [swapOf("K8s", "Kubernetes")];

    expect(read(term, equalTerm, there)).toEqual({
      isRefused: true,
      refusal: HERE,
      faulty: BOTH,
    });
  });

  test.each([
    ["Vue 3", "Vuejs", [swapOf("Vue", "Vuejs")]],
    ["Vue 3", "Nuxt base", [swapOf("Vue", "Nuxt base")]],
    [
      "Three",
      "Vue 3",
      [swapOf("Vue.js", "Progressive"), swapOf("Progressive", "Three")],
    ],
    // The new row joins the two groups that are there.
    ["Alpha", "Beta", [swapOf("Vue", "Alpha"), swapOf("Beta", "Vue 3")]],
  ])(
    "when %s and %s would make Vue 3 and Vue one name through the swaps there",
    (term, equalTerm, there) => {
      expect(read(term, equalTerm, there)).toEqual({
        isRefused: true,
        refusal: VUE,
        faulty: BOTH,
      });
    },
  );
});

describe("an add that goes through", () => {
  test("keeps the spellings as typed, without the spaces at their ends", () => {
    expect(read("  K8s ", " kubernetes  ")).toEqual({
      isRefused: false,
      swap: swapOf("K8s", "kubernetes"),
    });
  });

  test("takes two spellings the app already takes for one, and a third beside", () => {
    expect(read("React", "React.js")).toMatchObject({ isRefused: false });
    expect(
      read("React", "ReactJS", [swapOf("React", "React.js")]),
    ).toMatchObject({ isRefused: false });
  });

  test("takes terms of 60 characters, and Vue beside Vue.js", () => {
    expect(read(LONGEST, "K8s")).toMatchObject({ isRefused: false });
    expect(read("Vue", "Vue.js")).toMatchObject({ isRefused: false });
    expect(read("Vue 3", "Vue3")).toMatchObject({ isRefused: false });
  });
});
