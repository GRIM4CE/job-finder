import { describe, expect, test } from "vitest";
import { shownNameOf } from "../ask-name.ts";

describe("shownNameOf", () => {
  test.each([
    [
      "design systems and component libraries",
      "Design systems and component libraries",
    ],
    ["ui implementation", "UI implementation"],
    ["ai-assisted development", "AI-assisted development"],
    ["ai features", "AI features"],
    ["api design and integration", "API design and integration"],
    ["ai", "AI"],
    ["uikit upkeep", "Uikit upkeep"],
    ["airline experience", "Airline experience"],
  ])("shows the saved skill %s as %s", (name, shown) => {
    expect(shownNameOf({ name, kind: "duty" })).toBe(shown);
  });

  test("capitalizes a people skill too", () => {
    expect(shownNameOf({ name: "mentoring", kind: "people" })).toBe(
      "Mentoring",
    );
  });

  test.each(["Next.js", "gRPC", "npm", "ai SDK"])(
    "shows the technology %s as saved",
    (name) => {
      expect(shownNameOf({ name, kind: "technology" })).toBe(name);
    },
  );
});
