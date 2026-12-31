import { type Database, runInTransaction } from "../database-connection.ts";

export type PasskeyRow = {
  readonly id: number;
  readonly credential_id: string;
  readonly public_key: Uint8Array;
  readonly sign_count: number;
  readonly transports: string | null;
  readonly name: string;
  readonly created_at: string;
  readonly last_used_at: string | null;
};

export type NewPasskey = {
  readonly credentialId: string;
  readonly publicKey: Uint8Array;
  readonly signCount: number;
  readonly transports: readonly string[] | undefined;
  readonly name: string;
  readonly createdAt: string;
};

// The rows a reset deleted.
export type SignInReset = {
  readonly passkeyCount: number;
  readonly sessionCount: number;
};

export function countPasskeys(database: Database): number {
  const row = database
    .prepare("SELECT count(*) AS passkey_count FROM passkey")
    .get() as { passkey_count: number };
  return row.passkey_count;
}

export function listPasskeys(database: Database): PasskeyRow[] {
  return database
    .prepare("SELECT * FROM passkey ORDER BY created_at, id")
    .all() as PasskeyRow[];
}

// A session cannot exist without its passkey, so revoked sessions go too.
export function deletePasskey(database: Database, passkeyId: number): void {
  runInTransaction(database, () => {
    database.prepare("DELETE FROM session WHERE passkey_id = ?").run(passkeyId);
    database.prepare("DELETE FROM passkey WHERE id = ?").run(passkeyId);
  });
}

// A waiting challenge or add-device link would let its holder add a passkey
// after the reset, so both go too.
export function resetSignIn(database: Database): SignInReset {
  return runInTransaction(database, () => {
    const sessions = database.prepare("DELETE FROM session").run();
    const passkeys = database.prepare("DELETE FROM passkey").run();
    database.prepare("DELETE FROM webauthn_challenge").run();
    database.prepare("DELETE FROM device_invite").run();
    return {
      passkeyCount: Number(passkeys.changes),
      sessionCount: Number(sessions.changes),
    };
  });
}

export function listPasskeyCredentialIds(database: Database): string[] {
  return database
    .prepare("SELECT credential_id FROM passkey ORDER BY id")
    .all()
    .map((row) => (row as { credential_id: string }).credential_id);
}

export function insertPasskey(
  database: Database,
  passkey: NewPasskey,
): PasskeyRow {
  return database
    .prepare(
      `INSERT INTO passkey
         (credential_id, public_key, sign_count, transports, name, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      passkey.credentialId,
      passkey.publicKey,
      passkey.signCount,
      passkey.transports === undefined
        ? null
        : JSON.stringify(passkey.transports),
      passkey.name,
      passkey.createdAt,
    ) as PasskeyRow;
}

export function findPasskeyByCredentialId(
  database: Database,
  credentialId: string,
): PasskeyRow | undefined {
  return database
    .prepare("SELECT * FROM passkey WHERE credential_id = ?")
    .get(credentialId) as PasskeyRow | undefined;
}

// Throws when no passkey has the id, so a transaction around it rolls back.
export function recordPasskeyUse(
  database: Database,
  passkeyId: number,
  signCount: number,
  usedAt: string,
): PasskeyRow {
  const row = database
    .prepare(
      `UPDATE passkey SET sign_count = ?, last_used_at = ?
       WHERE id = ?
       RETURNING *`,
    )
    .get(signCount, usedAt, passkeyId) as PasskeyRow | undefined;
  if (row === undefined) {
    throw new Error(`No passkey has the id ${String(passkeyId)}.`);
  }
  return row;
}
