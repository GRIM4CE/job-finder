import { describe, expect, test } from "vitest";
import { readWeeklyGoalField } from "../weekly-goal-field";

describe("readWeeklyGoalField", () => {
  test.each([
    ["1", 1],
    ["10", 10],
    ["99", 99],
  ])("accepts %s", (value, goal) => {
    expect(readWeeklyGoalField(value)).toEqual({ isRefused: false, goal });
  });

  test.each(["", "0", "100", "2.5", "-3", "ten"])("refuses %j", (value) => {
    expect(readWeeklyGoalField(value)).toEqual({ isRefused: true });
  });
});
