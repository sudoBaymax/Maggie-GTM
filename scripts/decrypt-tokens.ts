/**
 * Rollback script: decrypts all encrypted tokens back to plaintext.
 * Requires the same ENCRYPTION_KEY that was used to encrypt.
 * If the key is lost, this script cannot recover the data.
 *
 * Usage (production — run by deployer only):
 *   read -s DB_URL
 *   read -s ENC_KEY
 *   DATABASE_URL="$DB_URL" DIRECT_URL="$DB_URL" ENCRYPTION_KEY="$ENC_KEY" npx tsx scripts/decrypt-tokens.ts
 *   unset DB_URL ENC_KEY
 *
 * Idempotent: skips values not prefixed with v1:.
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { decrypt, isEncrypted, type CryptoContext } from "../src/lib/crypto";
import { guardProdExecution } from "./guard";

interface FieldSpec {
  model: string;
  table: string;
  column: string;
  field: string;
  ownerField: string;
  idField: string;
}

const FIELDS: FieldSpec[] = [
  { model: "account", table: "accounts", column: "access_token", field: "access_token", ownerField: "userId", idField: "id" },
  { model: "account", table: "accounts", column: "refresh_token", field: "refresh_token", ownerField: "userId", idField: "id" },
  { model: "account", table: "accounts", column: "id_token", field: "id_token", ownerField: "userId", idField: "id" },
  { model: "gmailConnection", table: "gmail_connections", column: "accessToken", field: "accessToken", ownerField: "userId", idField: "id" },
  { model: "gmailConnection", table: "gmail_connections", column: "refreshToken", field: "refreshToken", ownerField: "userId", idField: "id" },
  { model: "user", table: "users", column: "mfaSecret", field: "mfaSecret", ownerField: "id", idField: "id" },
  { model: "connector", table: "connectors", column: "apiKey", field: "apiKey", ownerField: "connectorType", idField: "id" },
  { model: "connector", table: "connectors", column: "oauthToken", field: "oauthToken", ownerField: "connectorType", idField: "id" },
];

export async function main() {
  guardProdExecution("decrypt-tokens");

  if (!process.env.ENCRYPTION_KEY) {
    console.error("ENCRYPTION_KEY is not set. Cannot decrypt without the key.");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  let totalDecrypted = 0;
  let totalSkipped = 0;

  for (const spec of FIELDS) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const records = await (prisma as any)[spec.model].findMany({
      select: {
        [spec.idField]: true,
        [spec.ownerField]: true,
        [spec.field]: true,
      },
    });

    for (const record of records) {
      const value = record[spec.field];
      if (!value || typeof value !== "string") continue;

      if (!isEncrypted(value)) {
        totalSkipped++;
        continue;
      }

      const ctx: CryptoContext = {
        table: spec.table,
        column: spec.column,
        ownerId: record[spec.ownerField],
      };

      const decrypted = decrypt(value, ctx);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any)[spec.model].update({
        where: { [spec.idField]: record[spec.idField] },
        data: { [spec.field]: decrypted },
      });

      totalDecrypted++;
      console.log(
        `Decrypted ${spec.table}.${spec.column} for record ${record[spec.idField]}`
      );
    }
  }

  console.log(
    `\nDone. Decrypted: ${totalDecrypted}, Skipped (already plaintext): ${totalSkipped}`
  );

  await prisma.$disconnect();
}

if (process.argv[1]?.endsWith("decrypt-tokens.ts")) {
  main().catch((err) => {
    console.error("Rollback failed:", err.message);
    process.exit(1);
  });
}
