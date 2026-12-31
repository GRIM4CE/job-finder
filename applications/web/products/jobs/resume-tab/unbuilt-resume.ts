// What the Resume tab and a saved job's card say of a build that failed or was
// skipped for the budget. No database.
import type { ResumeState } from "@job-finder/database/resume-queries";

// The words of a button whose press, or whose build, failed (record 0140).
export const PRESS_FAILED_TEXT = "Failed, try again";

export type UnbuiltResumeState = Extract<ResumeState, "failed" | "over_budget">;

export type UnbuiltResumeText = {
  readonly title: string;
  readonly titleVariant: "status-bad" | "strong-small-body";
  readonly reason: string;
  readonly buttonText: string;
  // The press goes past the model budget.
  readonly isBudgetIgnored: boolean;
};

export function isUnbuiltResumeState(
  state: string | null | undefined,
): state is UnbuiltResumeState {
  return state === "failed" || state === "over_budget";
}

// A failed build says its own reason. A skipped one has none stored.
export function unbuiltResumeText(
  state: UnbuiltResumeState,
  lastError: string | null,
): UnbuiltResumeText {
  return state === "failed"
    ? {
        title: "The resume could not be built",
        titleVariant: "status-bad",
        reason: lastError ?? "",
        buttonText: "Rebuild",
        isBudgetIgnored: false,
      }
    : {
        title: "Resume skipped",
        titleVariant: "strong-small-body",
        reason: "The model budget is used up for now.",
        buttonText: "Build anyway",
        isBudgetIgnored: true,
      };
}
