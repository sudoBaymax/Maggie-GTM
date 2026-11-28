/**
 * Idempotent migration script: encrypts all plaintext tokens in the database.
 * Skips values already prefixed with v1: (already encrypted).
 *
 * Usage (production — run by deployer only):
 *   read -s DB_URL
 *   read -s ENC_KEY
 *   DATABASE_URL="$DB_URL" DIRECT_URL="$DB_URL" ENCRYPTION_KEY="$ENC_KEY" npx tsx scripts/encrypt-tokens.ts
 *   unset DB_URL ENC_KEY
 *
 * Usage (dev):
 *   npx tsx scripts/encrypt-tokens.ts
 *
 * Requires: ENCRYPTION_KEY and DATABASE_URL in environment.
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { encrypt, isEncrypted, type CryptoContext } from "../src/lib/crypto";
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
  guardProdExecution("encrypt-tokens");

  if (!process.env.ENCRYPTION_KEY) {
    console.error("ENCRYPTION_KEY is not set. Aborting.");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  // Phase 0: Move config.refreshToken → oauthToken for existing connectors
  const connectors = await prisma.connector.findMany({
    select: { id: true, connectorType: true, oauthToken: true, config: true },
  });

  for (const conn of connectors) {
    const cfg = conn.config as Record<string, unknown> | null;
    if (cfg?.refreshToken && !conn.oauthToken) {
      const { refreshToken, ...restConfig } = cfg as Record<string, unknown>;
      await prisma.connector.update({
        where: { id: conn.id },
        data: {
          oauthToken: refreshToken as string,
          config: restConfig as Record<string, string>,
        },
      });
      console.log(
        `Moved config.refreshToken → oauthToken for connector ${conn.connectorType}`
      );
    }
  }

  let totalEncrypted = 0;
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

      if (isEncrypted(value)) {
        totalSkipped++;
        continue;
      }

      const ctx: CryptoContext = {
        table: spec.table,
        column: spec.column,
        ownerId: record[spec.ownerField],
      };

      const encrypted = encrypt(value, ctx);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any)[spec.model].update({
        where: { [spec.idField]: record[spec.idField] },
        data: { [spec.field]: encrypted },
      });

      totalEncrypted++;
      // Never log the actual value
      console.log(
        `Encrypted ${spec.table}.${spec.column} for record ${record[spec.idField]}`
      );
    }
  }

  console.log(
    `\nDone. Encrypted: ${totalEncrypted}, Skipped (already encrypted): ${totalSkipped}`
  );

  await prisma.$disconnect();
}

// Auto-run when executed directly (not imported)
if (process.argv[1]?.endsWith("encrypt-tokens.ts")) {
  main().catch((err) => {
    console.error("Migration failed:", err.message);
    process.exit(1);
  });
}
