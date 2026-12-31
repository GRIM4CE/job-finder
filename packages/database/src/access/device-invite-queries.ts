import type { Database } from "../database-connection.ts";

export type DeviceInviteRow = {
  readonly id: number;
  readonly code_hash: string;
  readonly created_at: string;
  readonly expires_at: string;
  readonly used_at: string | null;
};

export type NewDeviceInvite = {
  readonly codeHash: string;
  readonly createdAt: string;
  readonly expiresAt: string;
};

export function insertDeviceInvite(
  database: Database,
  invite: NewDeviceInvite,
): DeviceInviteRow {
  return database
    .prepare(
      `INSERT INTO device_invite (code_hash, created_at, expires_at)
       VALUES (?, ?, ?)
       RETURNING *`,
    )
    .get(
      invite.codeHash,
      invite.createdAt,
      invite.expiresAt,
    ) as DeviceInviteRow;
}

export function findDeviceInviteByCodeHash(
  database: Database,
  codeHash: string,
): DeviceInviteRow | undefined {
  return database
    .prepare("SELECT * FROM device_invite WHERE code_hash = ?")
    .get(codeHash) as DeviceInviteRow | undefined;
}

// Undefined means it was already used, so only one caller can win.
export function markDeviceInviteUsed(
  database: Database,
  inviteId: number,
  usedAt: string,
): DeviceInviteRow | undefined {
  return database
    .prepare(
      `UPDATE device_invite SET used_at = ?
       WHERE id = ? AND used_at IS NULL
       RETURNING *`,
    )
    .get(usedAt, inviteId) as DeviceInviteRow | undefined;
}

export function deleteExpiredDeviceInvites(
  database: Database,
  now: string,
): void {
  database.prepare("DELETE FROM device_invite WHERE expires_at <= ?").run(now);
}
