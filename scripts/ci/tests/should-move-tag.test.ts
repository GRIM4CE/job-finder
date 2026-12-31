import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = path.resolve(import.meta.dirname, "../should-move-tag.sh");
const UNKNOWN_COMMIT = "0123456789012345678901234567890123456789";

// Nothing of the machine's own Git setup, such as signing or hooks.
const GIT_ENVIRONMENT = {
  PATH: process.env.PATH,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

const commits = { older: "", newer: "", unrelated: "" };
let repository = "";

function git(...commandArguments: string[]): string {
  return execFileSync("git", commandArguments, {
    cwd: repository,
    env: GIT_ENVIRONMENT,
    encoding: "utf8",
  }).trim();
}

function commit(message: string): string {
  git("commit", "--allow-empty", "--message", message);
  return git("rev-parse", "HEAD");
}

function shouldMoveTag(held: string, current: string): string {
  const { stdout, status } = spawnSync("bash", [SCRIPT, held, current], {
    cwd: repository,
    env: GIT_ENVIRONMENT,
    encoding: "utf8",
  });
  expect(status).toBe(0);
  return stdout.trim();
}

beforeAll(() => {
  repository = mkdtempSync(path.join(tmpdir(), "should-move-tag-"));
  git("init", "--initial-branch=main");
  commits.older = commit("older");
  commits.newer = commit("newer");
  git("switch", "--orphan", "other");
  commits.unrelated = commit("unrelated");
});

afterAll(() => {
  rmSync(repository, { recursive: true });
});

describe("should-move-tag.sh", () => {
  it("prints false when latest holds a descendant of this run's commit", () => {
    expect(shouldMoveTag(commits.newer, commits.older)).toBe("false");
  });

  it.each([
    ["latest holds no revision", () => ""],
    ["latest holds a commit Git does not know", () => UNKNOWN_COMMIT],
    ["latest holds this run's commit", () => commits.newer],
    ["latest holds an older commit", () => commits.older],
    ["latest holds an unrelated commit", () => commits.unrelated],
  ])("prints true when %s", (_case, held) => {
    expect(shouldMoveTag(held(), commits.newer)).toBe("true");
  });
});
