import { describe, expect, it } from "vitest";
import { branchFor, pathFor } from "../claude-worktree-hook.ts";

describe("branchFor", () => {
  it("puts the worktree's branch in the claude folder", () => {
    expect(branchFor("bold-oak-a3f2")).toBe("claude/bold-oak-a3f2");
  });

  it("refuses a name that could reach outside the folder", () => {
    expect(() => branchFor("../main")).toThrow(/is not a worktree name/v);
    expect(() => branchFor("a b")).toThrow(/is not a worktree name/v);
  });
});

describe("pathFor", () => {
  const list = JSON.stringify({
    items: [
      { branch: "main", worktree: { path: "/checkout" } },
      {
        branch: "claude/bold-oak",
        worktree: { path: "/checkout/.claude/worktrees/bold-oak" },
      },
    ],
  });

  it("finds the folder Worktrunk made for the branch", () => {
    expect(pathFor(list, "claude/bold-oak")).toBe(
      "/checkout/.claude/worktrees/bold-oak",
    );
  });

  it("gives nothing for a branch it does not list", () => {
    expect(pathFor(list, "claude/other")).toBeUndefined();
  });
});
