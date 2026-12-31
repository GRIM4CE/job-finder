import { spawnSync } from "node:child_process";
import { dirname } from "node:path";

// Claude Code loads project skills from the main checkout, not the session's
// worktree, so a main branch left behind hands every session old skills.
const MAIN_BRANCH = "main";

export function canFastForward(branch: string, status: string): boolean {
  return branch === MAIN_BRANCH && status.trim() === "";
}

function git(cwd: string, gitArguments: readonly string[]): string | undefined {
  const result = spawnSync("git", gitArguments, { cwd, encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : undefined;
}

function updateMainCheckout(start: string): void {
  const commonDirectory = git(start, [
    "rev-parse",
    "--path-format=absolute",
    "--git-common-dir",
  ]);
  if (commonDirectory === undefined) return;
  const mainCheckout = dirname(commonDirectory);
  const branch = git(mainCheckout, ["branch", "--show-current"]);
  const status = git(mainCheckout, ["status", "--porcelain"]);
  if (branch === undefined || status === undefined) return;
  if (!canFastForward(branch, status)) return;
  git(mainCheckout, ["pull", "--ff-only", "--quiet", "origin", MAIN_BRANCH]);
}

if (import.meta.main) {
  updateMainCheckout(process.cwd());
}
