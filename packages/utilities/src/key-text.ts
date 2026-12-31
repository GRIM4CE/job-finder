const KEPT_OR_SEPARATOR = /([\p{L}\p{N}][+#]*)|[^\p{L}\p{N}]+/gu;

/** Normalizes a name for a key: lower case, one space between words, keeping a + or # after a letter or number, and a name of symbols alone as it is. */
export function keyText(text: string): string {
  const plain = text.normalize("NFKC").toLowerCase();
  const key = plain
    .replaceAll(KEPT_OR_SEPARATOR, (_match, kept: string | undefined) =>
      kept === undefined ? " " : kept,
    )
    .trim();
  return key === "" ? plain.trim() : key;
}
