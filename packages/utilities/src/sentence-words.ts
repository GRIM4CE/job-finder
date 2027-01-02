/** Returns the names as a sentence lists them: "A", "A and B", "A, B and C". Empty with none. */
export function listedNames(names: readonly string[]): string {
  const last = names.at(-1) ?? "";
  return names.length > 1
    ? `${names.slice(0, -1).join(", ")} and ${last}`
    : last;
}

/** Returns the words with their first letter as a capital, and nothing else changed. */
export function capitalizeFirstLetter(words: string): string {
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}
