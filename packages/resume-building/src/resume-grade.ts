// The grade of a resume, from what its page proves of the posting's asks, by
// the table of record 0137. No database and no model.
import type { AskLabel } from "@job-finder/database/deep-read-queries";
import type {
  AskCoverage,
  ResumeGrade as StoredGrade,
} from "@job-finder/database/resume-queries";

export type ResumeGrade = StoredGrade;

type WeighedAsk = {
  readonly label: AskLabel;
  readonly coverage: AskCoverage;
};

function isProven({ coverage }: WeighedAsk): boolean {
  return coverage === "proven";
}

// Null with no ask. A label with none counts as all and as most proven.
export function resumeGradeOf(asks: readonly WeighedAsk[]): ResumeGrade | null {
  if (asks.length === 0) {
    return null;
  }
  const ofLabel = (label: AskLabel) =>
    asks.filter((ask) => ask.label === label);
  const isAllProven = (label: AskLabel) => ofLabel(label).every(isProven);
  // More than half.
  const isMostProven = (label: AskLabel) => {
    const labelled = ofLabel(label);
    const unproven = labelled.filter((ask) => !isProven(ask));
    return (
      labelled.length === 0 ||
      labelled.length - unproven.length > unproven.length
    );
  };
  if (isAllProven("critical") && isAllProven("required")) {
    return isMostProven("preferred") ? "A" : "B";
  }
  return isMostProven("required") ? "C" : "D";
}
