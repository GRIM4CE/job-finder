import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

// Claude Code's WorktreeCreate and WorktreeRemove hooks hand worktrees to
// Worktrunk, so `.config/wt.toml` sets up and tears down every one of them.
const BRANCH_FOLDER = "claude";
const BASE = "origin/main";
const NAME_PATTERN = /^[\w.-]+$/;
const STANDARD_ERROR = 2;

type ListedWorktree = {
  readonly branch?: string;
  readonly worktree?: { readonly path?: string };
};

export function branchFor(name: string): string {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(`"${name}" is not a worktree name Worktrunk can take.`);
  }
  return `${BRANCH_FOLDER}/${name}`;
}

export function pathFor(listJson: string, branch: string): string | undefined {
  const { items = [] } = JSON.parse(listJson) as { items?: ListedWorktree[] };
  return items.find((item) => item.branch === branch)?.worktree?.path;
}

// Hook output must be only the path, so every tool's output goes to stderr.
function run(
  command: string,
  commandArguments: readonly string[],
  cwd: string,
) {
  const result = spawnSync(command, commandArguments, {
    cwd,
    stdio: ["ignore", STANDARD_ERROR, "inherit"],
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${commandArguments.join(" ")} failed.`);
  }
}

function create(input: { name?: unknown; cwd?: unknown }): void {
  const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();
  const branch = branchFor(String(input.name));
  run("git", ["fetch", "--quiet", "origin", "main"], cwd);
  // --yes approves this repository's own hooks; nothing can answer a prompt.
  run(
    "wt",
    ["switch", "--create", branch, "--base", BASE, "--no-cd", "--yes"],
    cwd,
  );
  const list = spawnSync("wt", ["list", "--format=json"], {
    cwd,
    encoding: "utf8",
  });
  const worktreePath = pathFor(list.stdout, branch);
  if (worktreePath === undefined) {
    throw new Error(`Worktrunk made ${branch} but does not list it.`);
  }
  console.log(worktreePath);
}

// No --reap: the Claude session that asks for the removal may itself be
// running inside the worktree. The pre-remove hook stops the dev server.
function remove(input: { worktree_path?: unknown; cwd?: unknown }): void {
  const worktreePath = String(input.worktree_path);
  const cwd = typeof input.cwd === "string" ? input.cwd : process.cwd();
  run(
    "wt",
    ["remove", worktreePath, "--no-delete-branch", "--foreground", "--yes"],
    cwd,
  );
  if (existsSync(worktreePath)) {
    throw new Error(`${worktreePath} is still there after the removal.`);
  }
}

if (import.meta.main) {
  const input = JSON.parse(readFileSync(0, "utf8")) as Record<string, unknown>;
  try {
    if (process.argv[2] === "create") {
      create(input);
    } else {
      remove(input);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
