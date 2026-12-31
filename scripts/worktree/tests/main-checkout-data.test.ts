import { describe, expect, it } from "vitest";
import { withVariable, withWorktreeVariables } from "../main-checkout-data.ts";

describe("withVariable", () => {
  it("replaces the line that sets the variable", () => {
    expect(
      withVariable("A=1\nGMAIL_CLIENT=real\nB=2\n", "GMAIL_CLIENT", "fake"),
    ).toBe("A=1\nGMAIL_CLIENT=fake\nB=2\n");
  });

  it("adds the variable when no line sets it", () => {
    expect(withVariable("A=1\n", "GMAIL_CLIENT", "fake")).toBe(
      "A=1\nGMAIL_CLIENT=fake\n",
    );
  });

  it("starts a new line when the file does not end with one", () => {
    expect(withVariable("A=1", "GMAIL_CLIENT", "fake")).toBe(
      "A=1\nGMAIL_CLIENT=fake\n",
    );
  });

  it("leaves a variable whose name only ends the same alone", () => {
    expect(
      withVariable("OLD_GMAIL_CLIENT=real\n", "GMAIL_CLIENT", "fake"),
    ).toBe("OLD_GMAIL_CLIENT=real\nGMAIL_CLIENT=fake\n");
  });
});

describe("withWorktreeVariables", () => {
  it("makes Gmail fake, so a worktree never reads real mail", () => {
    expect(withWorktreeVariables("DATABASE_PATH=./data/x.sqlite\n")).toBe(
      "DATABASE_PATH=./data/x.sqlite\nGMAIL_CLIENT=fake\n",
    );
  });
});
