import { describe, expect, test } from "vitest";
import { scoreBand } from "../score-band.ts";

describe("scoreBand", () => {
  test("is green at 80 and 100", () => {
    expect(scoreBand(80)).toBe("green");
    expect(scoreBand(100)).toBe("green");
  });

  test("is gray at 60 and 79", () => {
    expect(scoreBand(60)).toBe("gray");
    expect(scoreBand(79)).toBe("gray");
  });

  test("is red at 59 and 0", () => {
    expect(scoreBand(59)).toBe("red");
    expect(scoreBand(0)).toBe("red");
  });
});
