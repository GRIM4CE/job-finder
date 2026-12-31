export const ENTRY_CHARACTER_LIMIT = 60;
export const ENTRY_LIMIT = 20;

/** Says whether a list of entries takes no more. */
export function isEntryListFull(entries: readonly string[]): boolean {
  return entries.length >= ENTRY_LIMIT;
}

/** Returns the list with the typed text trimmed at its end, or the same list when the text adds nothing to it. */
export function withEntry(
  entries: readonly string[],
  typed: string,
): readonly string[] {
  const entry = typed.trim();
  const isRefused =
    entry === "" ||
    entry.length > ENTRY_CHARACTER_LIMIT ||
    isEntryListFull(entries) ||
    entries.some((held) => held.toLowerCase() === entry.toLowerCase());
  return isRefused ? entries : [...entries, entry];
}

/** Returns the name of the button that removes an entry. */
export function removeEntryName(entry: string): string {
  return `Remove ${entry}`;
}
