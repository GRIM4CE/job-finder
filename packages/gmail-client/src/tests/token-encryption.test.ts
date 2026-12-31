import { describe, expect, test } from "vitest";
import {
  decryptToken,
  encryptToken,
  TokenDecryptionError,
} from "../token-encryption.ts";

const KEY_BYTES = 32;
const KEY = Buffer.alloc(KEY_BYTES, 1);
const OTHER_KEY = Buffer.alloc(KEY_BYTES, 2);
const TOKEN = "a-made-up-refresh-token";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

describe("token encryption", () => {
  test("decrypting an encrypted token returns it", () => {
    expect(decryptToken(encryptToken(TOKEN, KEY), KEY)).toBe(TOKEN);
  });

  test("holds the nonce, the ciphertext and the tag, and does not show the token", () => {
    const blob = encryptToken(TOKEN, KEY);

    expect(blob.length).toBe(NONCE_BYTES + TOKEN.length + TAG_BYTES);
    expect(Buffer.from(blob).includes(Buffer.from(TOKEN))).toBe(false);
  });

  test("encrypting the same token twice gives different bytes", () => {
    expect(
      Buffer.from(encryptToken(TOKEN, KEY)).equals(encryptToken(TOKEN, KEY)),
    ).toBe(false);
  });

  test("decrypting with another key throws", () => {
    expect(() => decryptToken(encryptToken(TOKEN, KEY), OTHER_KEY)).toThrow(
      TokenDecryptionError,
    );
  });

  test("decrypting after one byte is changed throws, wherever it is", () => {
    const blob = encryptToken(TOKEN, KEY);
    for (const position of [0, NONCE_BYTES, blob.length - 1]) {
      const changed = Uint8Array.from(blob);
      changed[position] = (changed[position] ?? 0) ^ 1;

      expect(() => decryptToken(changed, KEY)).toThrow(TokenDecryptionError);
    }
  });

  test("decrypting a blob that is too short throws", () => {
    expect(() => decryptToken(new Uint8Array(NONCE_BYTES), KEY)).toThrow(
      TokenDecryptionError,
    );
  });

  test("decrypting with a key of the wrong length throws the same error, without the token", () => {
    const blob = encryptToken(TOKEN, KEY);

    expect(() => decryptToken(blob, Buffer.alloc(KEY_BYTES - 1))).toThrow(
      TokenDecryptionError,
    );
    expect(() => decryptToken(blob, OTHER_KEY)).not.toThrow(new RegExp(TOKEN));
  });
});
