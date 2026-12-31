import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const STYLE_FILE = /\.(scss|css)$/;
const BREAKPOINTS_FILE = "packages/design-system/styles/breakpoints.scss";
const APPLICATIONS_FOLDER = "applications/";
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /(^|[^:])\/\/.*$/gm;
const NOT_NEWLINE = /[^\n]/g;
const BREAKPOINT_ADVICE =
  "use @include laptop or @include phone from @job-finder/design-system/breakpoints";
const TEXT_ADVICE =
  "use a Text, Button or Link variant from packages/design-system";

type StyleRule = {
  readonly pattern: RegExp;
  readonly appliesTo: (path: string) => boolean;
  readonly problem: (match: RegExpExecArray) => string;
};

const isOutsideBreakpointsFile = (path: string): boolean =>
  path !== BREAKPOINTS_FILE;
const isScreenStyleFile = (path: string): boolean =>
  path.startsWith(APPLICATIONS_FOLDER);

const STYLE_RULES: readonly StyleRule[] = [
  {
    pattern: /@media[^{;]*\b(min-|max-)?(device-)?width\b/gi,
    appliesTo: isOutsideBreakpointsFile,
    problem: () => `an @media width; ${BREAKPOINT_ADVICE}`,
  },
  {
    pattern: /@media[^{;]*#\{/gi,
    appliesTo: isOutsideBreakpointsFile,
    problem: () => `an @media built by interpolation; ${BREAKPOINT_ADVICE}`,
  },
  {
    pattern: /@container[^{;]*\b(min-|max-)?(width|inline-size)\b/gi,
    appliesTo: isOutsideBreakpointsFile,
    problem: () => `an @container width; ${BREAKPOINT_ADVICE}`,
  },
  {
    pattern:
      /(?<=^|[{;\s])(-webkit-text-fill-color|color|font(?:-[a-z-]+)?|line-height|letter-spacing|text-decoration(?:-[a-z]+)?|text-transform)\s*:/gim,
    appliesTo: isScreenStyleFile,
    problem: (match) => `sets ${match[1]}; ${TEXT_ADVICE}`,
  },
  {
    pattern: /(?<=^|[{;\s])[\w-]*#\{[^}]*\}[\w-]*\s*:(?![^;{}\n]*\{)/gm,
    appliesTo: isScreenStyleFile,
    problem: (match) =>
      `names a property by interpolation, ${match[0].trim()}; ${TEXT_ADVICE}`,
  },
];

function listStyleFiles(): string[] {
  const output = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  );
  return output
    .split("\n")
    .filter((path) => STYLE_FILE.test(path))
    .filter((path) => !path.split("/").some((part) => part.startsWith(".")));
}

// Comments are blanked out, keeping their line breaks so line numbers hold.
export function withoutComments(text: string): string {
  return text
    .replace(BLOCK_COMMENT, (comment) => comment.replace(NOT_NEWLINE, ""))
    .replace(LINE_COMMENT, "$1");
}

function lineOf(text: string, position: number): number {
  return text.slice(0, position).split("\n").length;
}

export function styleProblems(path: string, text: string): string[] {
  return STYLE_RULES.filter((rule) => rule.appliesTo(path)).flatMap((rule) =>
    [...text.matchAll(rule.pattern)].map(
      (match) => `${path}:${lineOf(text, match.index)}: ${rule.problem(match)}`,
    ),
  );
}

function main(): void {
  const failures = listStyleFiles().flatMap((path) =>
    styleProblems(path, withoutComments(readFileSync(path, "utf8"))),
  );
  if (failures.length > 0) {
    console.error(
      `Style files that break the rules in linting/check-styles.ts:\n${failures.join("\n")}`,
    );
    process.exitCode = 1;
  }
}

// Importing this file, as the tests do, checks nothing.
if (import.meta.main) {
  main();
}
