import type { Database } from "@job-finder/database/database-connection";
import { sumMonthSpend } from "@job-finder/database/model-call-queries";

const MICRODOLLARS_PER_DOLLAR = 1_000_000;

// A day that is not used carries forward, and the allowance starts again on the
// 1st (record 0081).
export function allowanceSoFar(now: Date, dailyCapDollars: number): number {
  return dailyCapDollars * MICRODOLLARS_PER_DOLLAR * now.getUTCDate();
}

// Negative once the spend has passed the allowance.
export function availableBudget(
  database: Database,
  now: Date,
  dailyCapDollars: number,
): number {
  return allowanceSoFar(now, dailyCapDollars) - sumMonthSpend(database, now);
}

export function isCallOverBudget(
  database: Database,
  now: Date,
  budget: {
    readonly isBudgetIgnored: boolean;
    readonly dailyCapDollars: number;
  },
): boolean {
  return (
    !budget.isBudgetIgnored &&
    availableBudget(database, now, budget.dailyCapDollars) <= 0
  );
}
