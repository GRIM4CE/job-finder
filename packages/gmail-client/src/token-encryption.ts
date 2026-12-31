import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

// Retrying cannot help: the key is wrong, or the bytes changed or are too
// short.
export class TokenDecryptionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "TokenDecryptionError";
  }
}

// A fresh random nonce each time. The blob is the nonce, then the ciphertext,
// then the tag.
export function encryptToken(token: string, key: Uint8Array): Uint8Array {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(token, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([nonce, ciphertext, cipher.getAuthTag()]);
}

function decrypt(blob: Uint8Array, key: Uint8Array): string {
  const nonce = blob.subarray(0, NONCE_BYTES);
  const tag = blob.subarray(blob.length - TAG_BYTES);
  const ciphertext = blob.subarray(NONCE_BYTES, blob.length - TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

export function decryptToken(blob: Uint8Array, key: Uint8Array): string {
  if (blob.length < NONCE_BYTES + TAG_BYTES) {
    throw new TokenDecryptionError("The encrypted token is too short.");
  }
  try {
    return decrypt(blob, key);
  } catch (error) {
    throw new TokenDecryptionError(
      "The encrypted token cannot be read with this key.",
      { cause: error },
    );
  }
}
