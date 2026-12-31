import { describe, expect, it } from "vitest";
import { styleProblems, withoutComments } from "../check-styles.ts";

const SCREEN_STYLE = "applications/web/products/jobs/jobs-page.module.scss";
const BREAKPOINTS = "packages/design-system/styles/breakpoints.scss";
const DESIGN_SYSTEM_STYLE =
  "packages/design-system/components/text.module.scss";

function problems(path: string, text: string): string[] {
  return styleProblems(path, withoutComments(text));
}

describe("styleProblems", () => {
  describe("screen widths", () => {
    it.each([
      [
        "an @media width",
        "@media (min-width: 600px) { .a { margin: 0; } }",
        "an @media width",
      ],
      [
        "an interpolated @media",
        "@media #{$query} { .a { margin: 0; } }",
        "built by interpolation",
      ],
      [
        "an @container width",
        "@container (min-width: 20rem) { .a { margin: 0; } }",
        "an @container width",
      ],
    ])("refuses %s outside the breakpoints file", (_kind, text, expected) => {
      const found = problems(DESIGN_SYSTEM_STYLE, text);
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(expected);
    });

    it("lets the breakpoints file name widths", () => {
      const text = "@media (min-width: 600px) { .a { margin: 0; } }";
      expect(problems(BREAKPOINTS, text)).toEqual([]);
    });

    it("lets a style file use the mixins", () => {
      const text = "@include laptop { .a { margin: 0; } }";
      expect(problems(SCREEN_STYLE, text)).toEqual([]);
    });
  });

  describe("text styles in applications", () => {
    it.each([
      ["color", ".a { color: red; }"],
      ["font-size", ".a { font-size: 12px; }"],
      ["font", ".a { font: 12px sans-serif; }"],
      ["line-height", ".a { line-height: 1; }"],
      ["letter-spacing", ".a { letter-spacing: 1px; }"],
      ["text-transform", ".a { text-transform: uppercase; }"],
      ["text-decoration-line", ".a { text-decoration-line: underline; }"],
      ["-webkit-text-fill-color", ".a { -webkit-text-fill-color: red; }"],
      ["COLOR", ".a { COLOR: red; }"],
    ])("refuses %s in a screen's styles", (property, text) => {
      const found = problems(SCREEN_STYLE, text);
      expect(found).toHaveLength(1);
      expect(found[0]).toContain(`sets ${property}`);
    });

    it("refuses a property named by interpolation", () => {
      const found = problems(SCREEN_STYLE, ".a { #{$property}: red; }");
      expect(found).toHaveLength(1);
      expect(found[0]).toContain("names a property by interpolation");
    });

    it("lets a screen set layout", () => {
      const text = ".a { display: flex; margin: 0; background-color: white; }";
      expect(problems(SCREEN_STYLE, text)).toEqual([]);
    });

    it("lets the design system set text styles", () => {
      expect(problems(DESIGN_SYSTEM_STYLE, ".a { color: red; }")).toEqual([]);
    });
  });

  describe("comments", () => {
    it("ignores a rule inside a comment", () => {
      const text = "/* color: red; */\n// color: red;\n.a { margin: 0; }";
      expect(problems(SCREEN_STYLE, text)).toEqual([]);
    });

    it("keeps line numbers when it blanks a comment", () => {
      const text = "/* one\ntwo */\n.a { color: red; }";
      expect(problems(SCREEN_STYLE, text)[0]).toContain(`${SCREEN_STYLE}:3:`);
    });
  });
});
