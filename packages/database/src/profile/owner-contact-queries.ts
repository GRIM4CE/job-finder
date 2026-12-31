import type { Database } from "../database-connection.ts";

const OWNER_ID = 1;

export function findOwnerPhone(database: Database): string | undefined {
  const row = database
    .prepare("SELECT phone FROM owner_contact WHERE id = ?")
    .get(OWNER_ID) as { phone: string } | undefined;
  return row?.phone;
}

// Undefined removes the number. The one already there changes nothing.
export function saveOwnerPhone(
  database: Database,
  phone: string | undefined,
  now: Date,
): void {
  if (phone === undefined) {
    database.prepare("DELETE FROM owner_contact WHERE id = ?").run(OWNER_ID);
    return;
  }
  if (findOwnerPhone(database) === phone) {
    return;
  }
  database
    .prepare(
      `INSERT INTO owner_contact (id, phone, saved_at) VALUES (?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         phone = excluded.phone, saved_at = excluded.saved_at`,
    )
    .run(OWNER_ID, phone, now.toISOString());
}
