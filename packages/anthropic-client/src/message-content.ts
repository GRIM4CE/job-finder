import type { ClaudeMessageParams } from "./claude-client.ts";

// The user's text as one string, whether or not it was sent in blocks.
export function joinedText(
  content: ClaudeMessageParams["messages"][number]["content"],
): string {
  return typeof content === "string"
    ? content
    : content.map(({ text }) => text).join("");
}
