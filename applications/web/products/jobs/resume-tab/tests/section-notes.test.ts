import { describe, expect, test } from "vitest";
import { skillsLineOf } from "../section-notes";
import { askOf } from "./built-resume";

describe("the line under the skills", () => {
  const only = (id: number, name: string) => askOf(id, "skills_only", { name });

  test("is for one name", () => {
    expect(skillsLineOf([only(1, "Node.js"), askOf(2, "none")])).toBe(
      "Node.js is only here. No bullet on the page proves it.",
    );
  });

  test("is for two, the heavier first", () => {
    const asks = [
      askOf(1, "skills_only", { name: "Node.js", label: "preferred" }),
      askOf(2, "skills_only", { name: "Charts", label: "required" }),
    ];

    expect(skillsLineOf(asks)).toBe(
      "Charts and Node.js are only here. No bullet on the page proves them.",
    );
  });

  test("is for three", () => {
    const asks = [only(1, "A"), only(2, "B"), only(3, "C")];

    expect(skillsLineOf(asks)).toBe(
      "A, B and C are only here. No bullet on the page proves them.",
    );
  });

  test.each([[[]], [[askOf(1, "proven"), askOf(2, "none")]]])(
    "is not there for %o",
    (asks) => {
      expect(skillsLineOf(asks)).toBeUndefined();
    },
  );
});
