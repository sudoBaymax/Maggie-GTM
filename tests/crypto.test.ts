import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { encrypt, decrypt, isEncrypted, EncryptionError } from "@/lib/crypto";
import type { CryptoContext } from "@/lib/crypto";
import { assertDevDatabase, setTestEncryptionKey } from "./helpers";

beforeAll(() => {
  assertDevDatabase();
  setTestEncryptionKey();
});

afterAll(() => {
  delete process.env.ENCRYPTION_KEY;
});

const ctx: CryptoContext = {
  table: "test_table",
  column: "test_column",
  ownerId: "test_owner_123",
};

describe("encrypt / decrypt", () => {
  // Test 1: round-trip
  it("round-trips: encrypt then decrypt returns original", () => {
    const plaintext = "sk-ant-api03-some-secret-key-value";
    const ciphertext = encrypt(plaintext, ctx);
    const result = decrypt(ciphertext, ctx);
    expect(result).toBe(plaintext);
  });

  // Test 1b: different plaintexts produce different ciphertexts (random IV)
  it("produces different ciphertexts for the same plaintext (random IV)", () => {
    const plaintext = "same-value";
    const a = encrypt(plaintext, ctx);
    const b = encrypt(plaintext, ctx);
    expect(a).not.toBe(b);
    expect(decrypt(a, ctx)).toBe(plaintext);
    expect(decrypt(b, ctx)).toBe(plaintext);
  });

  // Test 2: tampered ciphertext
  it("throws on tampered ciphertext", () => {
    const ciphertext = encrypt("secret", ctx);
    const parts = ciphertext.split(":");
    // Flip a character in the ciphertext portion
    const tampered = parts[3]!;
    const flipped = tampered[0] === "a" ? "b" + tampered.slice(1) : "a" + tampered.slice(1);
    const bad = `${parts[0]}:${parts[1]}:${parts[2]}:${flipped}`;
    expect(() => decrypt(bad, ctx)).toThrow(EncryptionError);
  });

  // Test 3: wrong key
  it("throws when decrypting with a different key", () => {
    const ciphertext = encrypt("secret", ctx);
    // Change the key
    process.env.ENCRYPTION_KEY = Buffer.from(
      "fedcba9876543210fedcba9876543210" // different 32 bytes
    ).toString("base64");
    expect(() => decrypt(ciphertext, ctx)).toThrow(EncryptionError);
    // Restore
    process.env.ENCRYPTION_KEY = Buffer.from(
      "0123456789abcdef0123456789abcdef"
    ).toString("base64");
  });

  // Test 4: missing key
  it("throws when ENCRYPTION_KEY is not set", () => {
    const saved = process.env.ENCRYPTION_KEY;
    delete process.env.ENCRYPTION_KEY;
    expect(() => encrypt("secret", ctx)).toThrow("ENCRYPTION_KEY is not configured");
    expect(() => decrypt("v1:abc:def:ghi", ctx)).toThrow("ENCRYPTION_KEY is not configured");
    process.env.ENCRYPTION_KEY = saved;
  });

  // Test 4b: malformed key
  it("throws when ENCRYPTION_KEY is wrong length", () => {
    const saved = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = Buffer.from("tooshort").toString("base64");
    expect(() => encrypt("secret", ctx)).toThrow("32 bytes");
    process.env.ENCRYPTION_KEY = saved;
  });

  // Test 5: swapped between rows (different ownerId)
  it("throws when decrypting with wrong ownerId (swapped rows)", () => {
    const ctxA: CryptoContext = { table: "accounts", column: "access_token", ownerId: "user_A" };
    const ctxB: CryptoContext = { table: "accounts", column: "access_token", ownerId: "user_B" };
    const ciphertext = encrypt("token-for-A", ctxA);
    expect(() => decrypt(ciphertext, ctxB)).toThrow(EncryptionError);
  });

  // Test 6: swapped between columns (same owner)
  it("throws when decrypting with wrong column (swapped columns)", () => {
    const ctxToken: CryptoContext = { table: "accounts", column: "access_token", ownerId: "user_A" };
    const ctxRefresh: CryptoContext = { table: "accounts", column: "refresh_token", ownerId: "user_A" };
    const ciphertext = encrypt("my-token", ctxToken);
    expect(() => decrypt(ciphertext, ctxRefresh)).toThrow(EncryptionError);
  });

  // Test 7: dual-read (plaintext passes through)
  it("returns plaintext as-is when not prefixed with v1:", () => {
    const plaintext = "plain-token-value";
    const result = decrypt(plaintext, ctx);
    expect(result).toBe(plaintext);
  });

  // Test 8: isEncrypted
  it("isEncrypted returns true for v1: prefix", () => {
    const ciphertext = encrypt("secret", ctx);
    expect(isEncrypted(ciphertext)).toBe(true);
    expect(isEncrypted("plain-value")).toBe(false);
  });

  // Test 9: missing ownerId
  it("throws when ownerId is empty", () => {
    const badCtx: CryptoContext = { table: "t", column: "c", ownerId: "" };
    expect(() => encrypt("secret", badCtx)).toThrow("ownerId is required");
    expect(() => decrypt("v1:abc:def:ghi", badCtx)).toThrow("ownerId is required");
  });

  // Test 10: malformed ciphertext
  it("throws on malformed ciphertext format", () => {
    expect(() => decrypt("v1:only-two-parts", ctx)).toThrow("Malformed ciphertext");
  });

  // Test 11: tokens never in error messages
  it("does not leak plaintext or ciphertext in error messages", () => {
    const secret = "super-secret-token-value-12345";
    const ciphertext = encrypt(secret, ctx);
    const wrongCtx: CryptoContext = { ...ctx, ownerId: "wrong" };

    try {
      decrypt(ciphertext, wrongCtx);
      expect.fail("should have thrown");
    } catch (err) {
      const message = (err as Error).message;
      expect(message).not.toContain(secret);
      expect(message).not.toContain(ciphertext);
      // Should contain the table/column for debugging, but not the value
      expect(message).toContain("test_table");
    }
  });

  // Test 12: handles unicode and special characters
  it("round-trips unicode, emoji and special characters", () => {
    const values = [
      "café-résumé",
      "日本語テスト",
      "emoji-🔑-key",
      'quotes"and\'backslash\\',
      "newline\nand\ttab",
      "", // empty string — edge case
    ];
    for (const v of values) {
      if (v === "") {
        // Empty string still round-trips
        expect(decrypt(encrypt(v, ctx), ctx)).toBe(v);
      } else {
        const ct = encrypt(v, ctx);
        expect(decrypt(ct, ctx)).toBe(v);
      }
    }
  });
});
