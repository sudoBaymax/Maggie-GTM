import { DEV_PROJECT_REF } from "@/lib/constants";

export const TEST_PREFIX = "test_enc_";

export function assertDevDatabase(): void {
  const dbUrl = process.env.DATABASE_URL || "";
  const match = dbUrl.match(/postgres\.([a-z0-9]+):/);
  const ref = match?.[1] || "";
  if (ref !== DEV_PROJECT_REF) {
    throw new Error(
      `Tests must run against dev database (ref: ${DEV_PROJECT_REF}). ` +
        `Current ref: ${ref || "unknown"}. Aborting.`
    );
  }
}

export function setTestEncryptionKey(): void {
  process.env.ENCRYPTION_KEY = Buffer.from(
    "0123456789abcdef0123456789abcdef"
  ).toString("base64");
}
