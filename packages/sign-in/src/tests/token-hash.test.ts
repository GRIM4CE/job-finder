import { describe, expect, test } from "vitest";
import { hashToken } from "../token-hash.ts";

const SHA256_OF_ABC =
  "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const SHA256_HEX_LENGTH = 64;

describe("hashToken", () => {
  test("returns the known SHA-256 hex value of a fixed text", () => {
    expect(hashToken("abc")).toBe(SHA256_OF_ABC);
  });

  test("returns lower-case hex of full length", () => {
    expect(hashToken("another text")).toMatch(/^[\da-f]+$/);
    expect(hashToken("another text")).toHaveLength(SHA256_HEX_LENGTH);
  });
});
