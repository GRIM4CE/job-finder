export const MINIMUM_GOAL = 1;
export const MAXIMUM_GOAL = 99;
const WHOLE_NUMBER = /^\d{1,2}$/;

export type WeeklyGoalReading =
  | { readonly isRefused: false; readonly goal: number }
  | { readonly isRefused: true };

export function readWeeklyGoalField(value: string): WeeklyGoalReading {
  if (!WHOLE_NUMBER.test(value)) {
    return { isRefused: true };
  }
  const goal = Number(value);
  return goal >= MINIMUM_GOAL && goal <= MAXIMUM_GOAL
    ? { isRefused: false, goal }
    : { isRefused: true };
}
