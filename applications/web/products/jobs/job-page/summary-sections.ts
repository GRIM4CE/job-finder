import type { SummarySections } from "@job-finder/database/score-queries";

const SECTIONS: readonly {
  readonly key: keyof SummarySections;
  readonly heading: string;
}[] = [
  { key: "theCompany", heading: "The company" },
  { key: "theJob", heading: "The job" },
  { key: "payAndBenefits", heading: "Pay and benefits" },
];

// Only The company is left out when it has no items. The others are drawn, and
// say that nothing is stated.
export function shownSummarySections(sections: SummarySections): readonly {
  readonly heading: string;
  readonly items: readonly string[];
}[] {
  return SECTIONS.flatMap(({ key, heading }) => {
    const items = sections[key] ?? [];
    return key === "theCompany" && items.length === 0
      ? []
      : [{ heading, items }];
  });
}
