// Untrusted text must not close a prompt tag early or open another one. The names are plain letters, so they are not escaped.
export function neutralizeTags(
  text: string,
  tagNames: readonly string[],
): string {
  const tagStart = new RegExp(`<(?=\\s*/?\\s*(?:${tagNames.join("|")}))`, "gi");
  return text.replaceAll(tagStart, "&lt;");
}
