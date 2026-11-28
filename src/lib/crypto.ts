import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM encryption with associated authenticated data (AAD).
 *
 * AAD binds each ciphertext to its location (table:column:ownerId).
 * Copying a ciphertext to a different row or column fails decryption.
 *
 * Stored format: v1:<iv_b64>:<tag_b64>:<ct_b64>
 * AAD is NOT stored — the caller must recompute it from context.
 */

export interface CryptoContext {
  table: string;
  column: string;
  ownerId: string;
}

function getKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) {
    throw new EncryptionError("ENCRYPTION_KEY is not configured");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new EncryptionError(
      "ENCRYPTION_KEY must be 32 bytes, base64-encoded"
    );
  }
  return key;
}

export class EncryptionError extends Error {
  constructor(message: string) {
    // Never include the plaintext or ciphertext in the error message
    super(message);
    this.name = "EncryptionError";
  }
}

export function encrypt(plaintext: string, ctx: CryptoContext): string {
  if (!ctx.ownerId) {
    throw new EncryptionError(
      `Cannot encrypt ${ctx.table}.${ctx.column}: ownerId is required`
    );
  }

  const key = getKey();
  const iv = randomBytes(12);
  const aad = Buffer.from(`${ctx.table}:${ctx.column}:${ctx.ownerId}`);

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    "v1",
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decrypt(payload: string, ctx: CryptoContext): string {
  if (!ctx.ownerId) {
    throw new EncryptionError(
      `Cannot decrypt ${ctx.table}.${ctx.column}: ownerId is required`
    );
  }

  // Dual-read: plaintext values pass through during migration window
  if (!payload.startsWith("v1:")) {
    return payload;
  }

  const parts = payload.split(":");
  if (parts.length !== 4) {
    throw new EncryptionError(
      `Malformed ciphertext in ${ctx.table}.${ctx.column}`
    );
  }

  const [, ivB64, tagB64, ctB64] = parts;
  const key = getKey();
  const iv = Buffer.from(ivB64, "base64");
  const tag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(ctB64, "base64");
  const aad = Buffer.from(`${ctx.table}:${ctx.column}:${ctx.ownerId}`);

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  decipher.setAAD(aad);

  try {
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    throw new EncryptionError(
      `Decryption failed for ${ctx.table}.${ctx.column} (wrong key, tampered data, or mismatched binding)`
    );
  }
}

/**
 * Check if a value is already encrypted (starts with v1:).
 */
export function isEncrypted(value: string): boolean {
  return value.startsWith("v1:");
}
