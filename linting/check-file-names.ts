import { execFileSync } from "node:child_process";
import {
  ABBREVIATION_REPLACEMENTS,
  ALLOWED_SHORT_WORDS,
  VERSION_WORDS,
  WORDS_ALLOWED_FIRST,
} from "./name-word-lists.ts";

const KEBAB_PART = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const VERSION_NUMBER = /^v\d+$/;
const BARE_NUMBER = /^\d+$/;
const IMAGE_EXTENSIONS = new Set(["png", "svg", "ico", "webp", "jpg", "jpeg"]);
const REQUIRED_NAMES = new Set([
  "README.md",
  "CLAUDE.md",
  "AGENTS.md",
  "Dockerfile",
]);
const BARREL_NAMES = new Set(["index.ts", "index.tsx", "index.js"]);
const ROUTE_SEGMENT = /^(\([a-z0-9-]+\)|\[{1,2}(\.\.\.)?[a-zA-Z0-9]+\]{1,2})$/;
const ALLOWED = new Set(ALLOWED_SHORT_WORDS);
const NEXT_APP_FOLDER = /^applications\/[^/]+\/app$/;
// App quality's address (record 0139), where "app" is the app itself.
const ALLOWED_ROUTE_FOLDERS = new Set([
  "applications/web/app/(signed-in)/analytics/app-quality",
]);
const TEST_FILE = /\.test\.tsx?$/;
const OTHER_TEST_FILE = /\.(spec|test)\.[cm]?jsx?$|\.spec\.tsx?$/;
const TESTS_FOLDER = "tests";
const END_TO_END_FOLDER = "applications/web/tests/end-to-end/";

function listFiles(): string[] {
  const output = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  );
  return output.split("\n").filter((path) => path.length > 0);
}

function wordProblems(words: string[]): string[] {
  const problems: string[] = [];
  words.forEach((word, position) => {
    if (VERSION_NUMBER.test(word)) {
      problems.push(`"${word}" is a version number`);
    }
    const isAllowedFirst = position === 0 && WORDS_ALLOWED_FIRST.includes(word);
    if (VERSION_WORDS.includes(word) && !isAllowedFirst) {
      problems.push(`"${word}" marks a version; change the file in place`);
    }
    const replacements = ABBREVIATION_REPLACEMENTS[word];
    if (replacements !== undefined && !ALLOWED.has(word)) {
      problems.push(
        `"${word}" is an abbreviation; use ${replacements.join(" or ")}`,
      );
    }
  });
  return problems;
}

function folderProblems(folder: string, folderPath: string): string[] {
  const isExempt =
    NEXT_APP_FOLDER.test(folderPath) ||
    ROUTE_SEGMENT.test(folder) ||
    ALLOWED_ROUTE_FOLDERS.has(folderPath);
  if (isExempt) {
    return [];
  }
  if (!KEBAB_PART.test(folder)) {
    return ["is not kebab-case"];
  }
  return wordProblems(folder.split("-"));
}

function trailingNumberProblems(parts: string[], path: string): string[] {
  const extension = parts.at(-1) ?? "";
  const lastBaseWord = parts.slice(0, -1).at(-1)?.split("-").at(-1) ?? "";
  const isOrderedOrSized =
    IMAGE_EXTENSIONS.has(extension) ||
    path.startsWith("documentation/decisions/");
  if (parts.length > 1 && BARE_NUMBER.test(lastBaseWord) && !isOrderedOrSized) {
    return [`ends in a bare number, "${lastBaseWord}"`];
  }
  return [];
}

function fileProblems(name: string, path: string): string[] {
  if (REQUIRED_NAMES.has(name)) {
    return [];
  }
  if (BARREL_NAMES.has(name)) {
    return ["is a barrel file; import from the defining file instead"];
  }
  const parts = name.split(".");
  const problems = parts
    .filter((part) => !KEBAB_PART.test(part))
    .map((part) => `"${part}" is not kebab-case`);
  const isToolNamedFile = parts.includes("config") || name === "next-env.d.ts";
  if (isToolNamedFile) {
    return problems;
  }
  const words = parts.flatMap((part) => part.split("-"));
  return [
    ...problems,
    ...wordProblems(words),
    ...trailingNumberProblems(parts, path),
  ];
}

function testPlacementProblems(
  name: string,
  path: string,
  folders: string[],
): string[] {
  if (OTHER_TEST_FILE.test(name)) {
    return ["is a test not named .test.ts or .test.tsx; rename it"];
  }
  const isPlaced =
    folders.at(-1) === TESTS_FOLDER || path.startsWith(END_TO_END_FOLDER);
  if (TEST_FILE.test(name) && !isPlaced) {
    return ["is a test outside a tests folder; move it into one"];
  }
  return [];
}

export function pathProblems(path: string): string[] {
  const segments = path.split("/");
  if (segments.some((segment) => segment.startsWith("."))) {
    return [];
  }
  const name = segments.at(-1) ?? "";
  const folders = segments.slice(0, -1);
  const problems = folders.flatMap((folder, position) =>
    folderProblems(folder, folders.slice(0, position + 1).join("/")).map(
      (problem) => `folder "${folder}": ${problem}`,
    ),
  );
  problems.push(
    ...fileProblems(name, path),
    ...testPlacementProblems(name, path, folders),
  );
  return problems;
}

function main(): void {
  const failures = listFiles().flatMap((path) =>
    pathProblems(path).map((problem) => `${path}: ${problem}`),
  );
  if (failures.length > 0) {
    console.error(
      `File names that break the naming rules in linting/check-file-names.ts:\n${failures.join("\n")}`,
    );
    process.exitCode = 1;
  }
}

// Importing this file, as the tests do, checks nothing.
if (import.meta.main) {
  main();
}
