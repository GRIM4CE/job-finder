import { describe, expect, it } from "vitest";
import { canFastForward } from "../main-checkout-update.ts";

describe("canFastForward", () => {
  it("moves a clean main forward", () => {
    expect(canFastForward("main", "")).toBe(true);
  });

  it("leaves a main with changes in it alone", () => {
    expect(canFastForward("main", " M CLAUDE.md")).toBe(false);
    expect(canFastForward("main", "?? notes.md")).toBe(false);
  });

  it("leaves another branch alone", () => {
    expect(canFastForward("project/analytics", "")).toBe(false);
  });
});
