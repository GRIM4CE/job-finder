import { describe, expect, test } from "vitest";
import { salaryFieldText } from "../profile-words";

describe("salaryFieldText", () => {
  test("shows whole dollars as money, and nothing for no minimum", () => {
    expect(salaryFieldText(15_000_000)).toBe("$150,000");
    expect(salaryFieldText(100_000_000)).toBe("$1,000,000");
    expect(salaryFieldText(0)).toBe("$0");
    expect(salaryFieldText(null)).toBe("");
    expect(salaryFieldText(undefined)).toBe("");
  });
});
