import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { DatabaseSync, backup } from "node:sqlite";
import { parseEnv } from "node:util";

// DATABASE_PATH in .env is read from here, where `pnpm dev` runs.
const WEB_FOLDER = path.join("applications", "web");

// The copy carries main's Gmail connection, so a worker run here would read
// real mail unless Gmail is fake.
const WORKTREE_VARIABLES = { GMAIL_CLIENT: "fake" } as const;

export function withVariable(
  text: string,
  name: string,
  value: string,
): string {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  if (pattern.test(text)) {
    return text.replace(pattern, line);
  }
  const separator = text === "" || text.endsWith("\n") ? "" : "\n";
  return `${text}${separator}${line}\n`;
}

export function withWorktreeVariables(text: string): string {
  return Object.entries(WORKTREE_VARIABLES).reduce(
    (current, [name, value]) => withVariable(current, name, value),
    text,
  );
}

function mainCheckoutFolder(worktree: string): string {
  const commonFolder = execFileSync(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: worktree, encoding: "utf8" },
  ).trim();
  return path.dirname(commonFolder);
}

async function copyDatabase(
  main: string,
  worktree: string,
  databasePath: string,
) {
  const source = path.resolve(main, WEB_FOLDER, databasePath);
  const target = path.resolve(worktree, WEB_FOLDER, databasePath);
  if (existsSync(target)) {
    console.log("This worktree already has a database; it was left alone.");
    return;
  }
  if (!existsSync(source)) {
    console.log("The main checkout has no database yet, so none was copied.");
    return;
  }
  mkdirSync(path.dirname(target), { recursive: true });
  // A backup, not a file copy: main's dev server may be writing to it.
  const database = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(database, target);
  } finally {
    database.close();
  }
  console.log("Copied the main checkout's database into this worktree.");
}

async function main(): Promise<void> {
  const worktree = process.cwd();
  const mainFolder = mainCheckoutFolder(worktree);
  if (realpathSync(mainFolder) === realpathSync(worktree)) {
    console.log("This is the main checkout, so there is nothing to copy.");
    return;
  }
  const environmentPath = path.join(worktree, ".env");
  if (!existsSync(environmentPath)) {
    console.log("This worktree has no .env, so no database was copied.");
    return;
  }
  const text = readFileSync(environmentPath, "utf8");
  writeFileSync(environmentPath, withWorktreeVariables(text));
  const databasePath = parseEnv(text).DATABASE_PATH ?? "";
  if (databasePath === "") {
    console.log("DATABASE_PATH is not set, so no database was copied.");
  } else if (path.isAbsolute(databasePath)) {
    console.log("DATABASE_PATH is absolute, so every checkout shares it.");
  } else {
    await copyDatabase(mainFolder, worktree, databasePath);
  }
}

if (import.meta.main) {
  await main();
}
