import type { Database } from "../database-connection.ts";

// The one read of a resume's bytes (record 0146). Undefined with no PDF.
export function findResumePdf(
  database: Database,
  resumeId: number,
): Uint8Array | undefined {
  const row = database
    .prepare("SELECT pdf FROM resume WHERE id = ?")
    .get(resumeId) as { pdf: Uint8Array | null } | undefined;
  return row?.pdf ?? undefined;
}
