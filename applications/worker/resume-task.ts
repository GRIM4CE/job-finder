import { isObject } from "@job-finder/utilities/type-checks";

export type ResumeTask = {
  readonly resumeId: number;
  readonly isBudgetIgnored: boolean;
};

export function readResumeTask(payload: unknown, kind: string): ResumeTask {
  const { resumeId, ignoreBudget } = isObject(payload) ? payload : {};
  if (typeof resumeId !== "number" || !Number.isInteger(resumeId)) {
    throw new Error(`The ${kind} payload has no resumeId.`);
  }
  return { resumeId, isBudgetIgnored: ignoreBudget === true };
}
