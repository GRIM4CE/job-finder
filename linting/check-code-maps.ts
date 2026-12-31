import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { openTestDatabase } from "../packages/database/src/test-database.ts";

type CodeMap = {
  readonly page: string;
  readonly covers: (relativePath: string) => boolean;
  readonly names: () => readonly string[];
};

// The file names Next.js gives a meaning to in the app folder.
const NEXT_FILE =
  /(^|\/)(page|route|layout|not-found|error|loading|template|default|manifest|robots|sitemap|icon|apple-icon|opengraph-image)\.[a-z]+$/;
const SOURCE_FILE = /\.tsx?$/;
const TESTS_FOLDER = /(^|\/)tests\//;
const TASK_KIND = /export const \w+_TASK_KIND = "([a-z_]+)"/g;
const LINK_TARGET = /\]\((?:<([^>]+)>|([^)\s]+))\)/g;
const OUTSIDE_LINK = /^([a-z]+:|#)/;

function listFiles(): string[] {
  const output = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  );
  return output.split("\n").filter((file) => file.length > 0);
}

function listTables(): string[] {
  const database = openTestDatabase();
  const rows = database
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all();
  database.close();
  return rows.map((row) => String(row.name));
}

export function findTaskKinds(sources: readonly string[]): string[] {
  return sources.flatMap((source) =>
    [...source.matchAll(TASK_KIND)].map((match) => match[1]),
  );
}

function listTaskKinds(): string[] {
  const sources = listFiles()
    .filter(
      (file) =>
        file.startsWith("packages/") &&
        SOURCE_FILE.test(file) &&
        !TESTS_FOLDER.test(file),
    )
    .map((file) => readFileSync(file, "utf8"));
  return findTaskKinds(sources);
}

const isCodeFile = (relativePath: string): boolean =>
  SOURCE_FILE.test(relativePath) && !TESTS_FOLDER.test(relativePath);

const CODE_MAPS: readonly CodeMap[] = [
  {
    page: "applications/web/app/README.md",
    covers: (relativePath) => NEXT_FILE.test(relativePath),
    names: () => [],
  },
  {
    page: "packages/database/README.md",
    covers: (relativePath) =>
      relativePath.startsWith("src/") && isCodeFile(relativePath),
    names: listTables,
  },
  {
    page: "applications/worker/README.md",
    covers: (relativePath) =>
      !relativePath.includes("/") && isCodeFile(relativePath),
    names: listTaskKinds,
  },
];

// A file is listed by a link to it; a table or task kind by its name in code
// format.
export function isListed(page: string, item: string): boolean {
  return (
    page.includes(`\`${item}\``) ||
    page.includes(`](${item})`) ||
    page.includes(`](<${item}>)`)
  );
}

export function linkTargets(page: string): string[] {
  return [...page.matchAll(LINK_TARGET)]
    .map((match) => match[1] ?? match[2])
    .filter((target) => !OUTSIDE_LINK.test(target));
}

export function pageProblems(
  page: string,
  files: readonly string[],
  names: readonly string[],
  exists: (target: string) => boolean,
): string[] {
  return [
    ...files
      .filter((file) => !isListed(page, file))
      .map((file) => `does not list the file ${file}`),
    ...names
      .filter((name) => !isListed(page, name))
      .map((name) => `does not name \`${name}\``),
    ...linkTargets(page)
      .filter((target) => !exists(target))
      .map((target) => `links to ${target}, which does not exist`),
  ];
}

function codeMapProblems(codeMap: CodeMap, allFiles: readonly string[]) {
  const folder = path.dirname(codeMap.page);
  const files = allFiles
    .filter((file) => file.startsWith(`${folder}/`))
    .map((file) => file.slice(folder.length + 1))
    .filter((relativePath) => codeMap.covers(relativePath));
  const page = readFileSync(codeMap.page, "utf8");
  return pageProblems(page, files, codeMap.names(), (target) =>
    existsSync(path.join(folder, target)),
  ).map((problem) => `${codeMap.page}: ${problem}`);
}

function main(): void {
  const allFiles = listFiles();
  const failures = CODE_MAPS.flatMap((codeMap) =>
    codeMapProblems(codeMap, allFiles),
  );
  if (failures.length > 0) {
    console.error(
      `Code maps out of step with the code. Update the page in the same change:\n${failures.join("\n")}`,
    );
    process.exitCode = 1;
  }
}

// Importing this file, as the tests do, checks nothing.
if (import.meta.main) {
  main();
}
