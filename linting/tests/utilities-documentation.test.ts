import { ESLint, Linter } from "eslint";
import path from "node:path";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { utilitiesDocumentation } from "../utilities-documentation.ts";

const REPOSITORY_ROOT = path.join(import.meta.dirname, "..", "..");
const RULE = "local/utilities-documentation";
const DISABLE_RULE = "@eslint-community/eslint-comments/no-restricted-disable";
const SOURCE_FILE = "packages/utilities/src/cents.ts";
const TEST_FILE = "packages/utilities/src/tests/cents.test.ts";
const OTHER_PACKAGE_FILE = "packages/sign-in/src/owner-login.ts";
const TEST_TIMEOUT_MILLISECONDS = 40_000;

const linter = new Linter();

function problemsIn(source: string): string[] {
  return linter
    .verify(source, {
      languageOptions: { parser: tseslint.parser },
      linterOptions: { reportUnusedDisableDirectives: "off" },
      plugins: {
        local: { rules: { "utilities-documentation": utilitiesDocumentation } },
      },
      rules: { [RULE]: "error" },
    })
    .map((message) => message.message);
}

const eslint = new ESLint({
  cwd: REPOSITORY_ROOT,
  overrideConfigFile: path.join(REPOSITORY_ROOT, "eslint.config.js"),
});

async function ruleSetting(repositoryPath: string): Promise<unknown> {
  const resolved = await eslint.calculateConfigForFile(
    path.join(REPOSITORY_ROOT, repositoryPath),
  );
  return resolved?.rules?.[RULE];
}

describe("utilitiesDocumentation", () => {
  it.each([
    ["an exported function with no JSDoc block", "export function a() {}"],
    ["a function that is not exported, with no JSDoc block", "function a() {}"],
    [
      "a default-exported function with no JSDoc block",
      "export default function a() {}",
    ],
    [
      "an arrow function in a constant, with no JSDoc block",
      "export const a = () => 1;",
    ],
  ])("refuses %s", (_name, source) => {
    expect(problemsIn(source)).toEqual([
      expect.stringContaining("needs a JSDoc block"),
    ]);
  });

  it.each([
    ["a // comment above a function", "// a\n/** b */\nfunction a() {}"],
    ["a // comment inside a body", "/** a */\nfunction a() {\n  // b\n}"],
    ["a // comment after code on the same line", "const a = 1; // b"],
    ["a plain block comment", "/* a */\nconst a = 1;"],
    ["a plain block comment above a function", "/* a */\nfunction a() {}"],
    ["a JSDoc block inside a body", "/** a */\nfunction a() {\n  /** b */\n}"],
    ["a JSDoc block at the end of a file", "const a = 1;\n/** b */"],
    ["a JSDoc block above an import", "/** a */\nimport { b } from 'b';"],
    ["a JSDoc block above a let", "/** a */\nlet a = 1;"],
    [
      "a JSDoc block above an export list",
      "const a = 1;\n/** b */\nexport { a };",
    ],
    ["a JSDoc block above an expression", "/** a */\nconsole.log(1);"],
    ["a JSDoc block above a class", "/** a */\nclass A {}"],
    [
      "a blank line between a block and its function",
      "/** a */\n\nfunction a() {}",
    ],
    [
      "a blank line between a block and its constant",
      "/** a */\n\nconst a = 1;",
    ],
  ])("refuses %s", (_name, source) => {
    expect(problemsIn(source).join("\n")).toContain(
      "Only a one-line JSDoc block directly above",
    );
  });

  it.each([
    ["a block with two lines of text", "/**\n * a\n * b\n */\nfunction a() {}"],
    ["a block with only a tag", "/** @returns a number */\nfunction a() {}"],
    [
      "a block with a tag on its own line",
      "/**\n * @returns\n */\nconst a = 1;",
    ],
    ["an empty block", "/** */\nfunction a() {}"],
    ["an empty three-line block", "/**\n *\n */\nfunction a() {}"],
    ["a block with only stars", "/***/\nfunction a() {}"],
  ])("refuses %s", (_name, source) => {
    expect(problemsIn(source)).toEqual([
      expect.stringContaining("holds one line of text"),
    ]);
  });

  it.each([
    ["a one-line block above a function", "/** a */\nfunction a() {}"],
    [
      "a one-line block above an exported function",
      "/** a */\nexport function a() {}",
    ],
    ["a three-line block holding one line", "/**\n * a\n */\nfunction a() {}"],
    ["an arrow function with a block", "/** a */\nexport const a = () => 1;"],
    [
      "a default-exported function with a one-line block",
      "/** a */\nexport default function a() {}",
    ],
    ["a type with no comment", "export type A = string;"],
    ["a type with a one-line block", "/** a */\nexport type A = string;"],
    ["an interface with a one-line block", "/** a */\ninterface A {}"],
    ["a constant with no comment", "const A = 1;"],
    ["a constant with a one-line block", "/** a */\nconst A = 1;"],
    [
      "an eslint-disable-next-line comment with a description",
      "/** a */\n// eslint-disable-next-line no-empty-function -- a reason\nfunction a() {}",
    ],
    [
      "a @ts-expect-error comment with a description",
      "const a: number =\n  // @ts-expect-error -- a reason\n  'b';",
    ],
  ])("accepts %s", (_name, source) => {
    expect(problemsIn(source)).toEqual([]);
  });
});

describe("the utilities documentation rule in the repository's configuration", () => {
  it(
    "is on for a utilities source file",
    async () => {
      expect(await ruleSetting(SOURCE_FILE)).toEqual([2]);
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  it.each([
    ["a utilities test", TEST_FILE],
    ["a file in another package", OTHER_PACKAGE_FILE],
  ])(
    "is off for %s",
    async (_name, repositoryPath) => {
      expect(await ruleSetting(repositoryPath)).toBeUndefined();
    },
    TEST_TIMEOUT_MILLISECONDS,
  );

  it("cannot be switched off in a comment", async () => {
    const resolved = await eslint.calculateConfigForFile(
      path.join(REPOSITORY_ROOT, SOURCE_FILE),
    );
    expect(resolved?.rules?.[DISABLE_RULE]).toContain(RULE);
  });
});
