import type { Database } from "../database-connection.ts";

export const POSTING_READERS = ["haiku", "sonnet"] as const;

// Which model reads postings as they arrive (record 0139).
export type PostingReader = (typeof POSTING_READERS)[number];

export type PostingReaderChoice = {
  readonly reader: PostingReader;
  // Undefined while the owner has never picked.
  readonly savedAt: string | undefined;
};

const CHOICE_ID = 1;
const DEFAULT_READER: PostingReader = "haiku";

export function findPostingReader(database: Database): PostingReaderChoice {
  const row = database
    .prepare("SELECT reader, saved_at FROM posting_reader WHERE id = ?")
    .get(CHOICE_ID) as { reader: PostingReader; saved_at: string } | undefined;
  return { reader: row?.reader ?? DEFAULT_READER, savedAt: row?.saved_at };
}

// The reader in use changes nothing: its saved_at says from when its reads count,
// and with no row every one of them does.
export function savePostingReader(
  database: Database,
  reader: PostingReader,
  now: Date,
): void {
  if (findPostingReader(database).reader === reader) {
    return;
  }
  database
    .prepare(
      `INSERT INTO posting_reader (id, reader, saved_at) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         reader = excluded.reader, saved_at = excluded.saved_at`,
    )
    .run(CHOICE_ID, reader, now.toISOString());
}
