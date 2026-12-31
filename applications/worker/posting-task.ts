import { isObject } from "@job-finder/utilities/type-checks";

export type PostingTask = {
  readonly postingId: number;
  readonly isBudgetIgnored: boolean;
};

// Set on a task the owner asked for, which runs past the budget.
export function isBudgetIgnoredBy(payload: unknown): boolean {
  return isObject(payload) && payload.ignoreBudget === true;
}

export function readPostingTask(payload: unknown, kind: string): PostingTask {
  const fields = isObject(payload) ? payload : {};
  const { postingId } = fields;
  if (typeof postingId !== "number" || !Number.isInteger(postingId)) {
    throw new Error(`The ${kind} payload has no postingId.`);
  }
  return { postingId, isBudgetIgnored: isBudgetIgnoredBy(payload) };
}

// For a queued task's payload, still JSON. Undefined for one that cannot be
// read: its handler fails that task.
export function queuedPostingId(
  payloadJson: string,
  kind: string,
): number | undefined {
  try {
    return readPostingTask(JSON.parse(payloadJson), kind).postingId;
  } catch {
    return undefined;
  }
}
