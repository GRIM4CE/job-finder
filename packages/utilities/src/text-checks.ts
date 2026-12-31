/** Says whether text holds anything besides spaces; null and undefined are not filled. */
export function isFilled(text: string | null | undefined): text is string {
  return text !== null && text !== undefined && text.trim() !== "";
}

/** Returns a string trimmed, or undefined when the value is not text or is blank. */
export function trimmedText(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const text = value.trim();
  return text === "" ? undefined : text;
}

const PATTERN_CHARACTERS = /[$()*+.?[\\\]^{|}]/g;

/** Returns the first words of text that match these as words of their own, as the text writes them, letter case and runs of spaces aside. */
export function wordsAsWritten(
  text: string,
  words: string,
): string | undefined {
  const sought = words
    .trim()
    .split(/\s+/)
    .map((word) => word.replaceAll(PATTERN_CHARACTERS, "\\$&"))
    .join("\\s+");
  const pattern = `(?<![\\p{L}\\p{N}])${sought}(?![\\p{L}\\p{N}])`;
  return sought === "" ? undefined : new RegExp(pattern, "iu").exec(text)?.[0];
}
