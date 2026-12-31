// A Claude Code PreToolUse hook, set in .claude/settings.json. Exit code 2
// stops the command.

import { execFileSync } from "node:child_process";
import { text } from "node:stream/consumers";
import { refusalFor } from "./merge-rules.ts";

const BLOCKING_EXIT_CODE = 2;

function readCommand(input: string): string {
  const call: unknown = JSON.parse(input);
  if (typeof call !== "object" || call === null || !("tool_input" in call)) {
    throw new Error("The hook input has no tool_input.");
  }
  const { tool_input: toolInput } = call;
  if (typeof toolInput !== "object" || toolInput === null) {
    return "";
  }
  return "command" in toolInput && typeof toolInput.command === "string"
    ? toolInput.command
    : "";
}

function readBase(selector: string): string | undefined {
  try {
    return execFileSync(
      "gh",
      ["pr", "view", selector, "--json", "baseRefName", "--jq", ".baseRefName"],
      // gh prints hints to standard error, which would bury the refusal.
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    return undefined;
  }
}

const refusal = refusalFor(readCommand(await text(process.stdin)), readBase);
if (refusal !== undefined) {
  console.error(
    `Refused: ${refusal}. The owner merges into main. Do not get the same result another way.`,
  );
  process.exitCode = BLOCKING_EXIT_CODE;
}
