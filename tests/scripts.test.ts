import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isEncrypted, encrypt, type CryptoContext } from "@/lib/crypto";
import { assertDevDatabase, setTestEncryptionKey, TEST_PREFIX } from "./helpers";

/**
 * Tests for the encrypt-tokens and decrypt-tokens scripts.
 * These simulate the actual migration by running the same logic
 * that the scripts use, against the dev database.
 */

let prisma: PrismaClient;
let testUserId: string;

beforeAll(async () => {
  assertDevDatabase();
  setTestEncryptionKey();

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  prisma = new PrismaClient({ adapter });

  // Create test user
  testUserId = `${TEST_PREFIX}scripts_${Date.now()}`;
  await prisma.user.create({
    data: {
      id: testUserId,
      name: `${TEST_PREFIX}Script Test User`,
      email: `${TEST_PREFIX}scripts_${Date.now()}@magnihq.com`,
    },
  });
});

afterAll(async () => {
  await prisma.connector.deleteMany({
    where: { connectorType: { startsWith: TEST_PREFIX } },
  });
  await prisma.gmailConnection.deleteMany({
    where: { userId: testUserId },
  });
  await prisma.account.deleteMany({
    where: { userId: testUserId },
  });
  await prisma.user.deleteMany({
    where: { id: { startsWith: `${TEST_PREFIX}scripts` } },
  });
  await prisma.$disconnect();
});

describe("encrypt-tokens script logic", () => {
  it("encrypts plaintext rows and skips already-encrypted rows", async () => {
    // Create plaintext rows
    await prisma.gmailConnection.create({
      data: {
        userId: testUserId,
        email: `${TEST_PREFIX}scripts@magnihq.com`,
        accessToken: "plain-access-token",
        refreshToken: "plain-refresh-token",
        expiresAt: new Date(Date.now() + 3600000),
        scopes: ["gmail.send"],
      },
    });

    // Simulate the encrypt script: find plaintext, encrypt
    const connections = await prisma.gmailConnection.findMany({
      select: { id: true, userId: true, accessToken: true, refreshToken: true },
    });

    for (const conn of connections) {
      if (conn.accessToken && !isEncrypted(conn.accessToken)) {
        const ctx: CryptoContext = {
          table: "gmail_connections",
          column: "accessToken",
          ownerId: conn.userId,
        };
        await prisma.gmailConnection.update({
          where: { id: conn.id },
          data: { accessToken: encrypt(conn.accessToken, ctx) },
        });
      }
      if (conn.refreshToken && !isEncrypted(conn.refreshToken)) {
        const ctx: CryptoContext = {
          table: "gmail_connections",
          column: "refreshToken",
          ownerId: conn.userId,
        };
        await prisma.gmailConnection.update({
          where: { id: conn.id },
          data: { refreshToken: encrypt(conn.refreshToken, ctx) },
        });
      }
    }

    // Verify: raw values should be encrypted
    const raw = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(isEncrypted(raw!.accessToken)).toBe(true);
    expect(isEncrypted(raw!.refreshToken)).toBe(true);

    // Run again: should skip already-encrypted rows (idempotent)
    const before = raw!.accessToken;
    const connections2 = await prisma.gmailConnection.findMany({
      select: { id: true, userId: true, accessToken: true },
    });
    for (const conn of connections2) {
      if (conn.accessToken && !isEncrypted(conn.accessToken)) {
        // This should NOT execute for our row
        throw new Error("Should have been skipped");
      }
    }
    const after = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    // Ciphertext unchanged
    expect(after!.accessToken).toBe(before);
  });

  it("moves config.refreshToken → oauthToken", async () => {
    // Create a connector with refreshToken inside config
    await prisma.connector.create({
      data: {
        connectorType: `${TEST_PREFIX}hubspot_migrate`,
        apiKey: "plain-api-key",
        config: {
          refreshToken: "oauth-refresh-token-in-config",
          expiresIn: 3600,
          tokenType: "Bearer",
        },
        status: "CONNECTED",
        connectedById: testUserId,
        connectedAt: new Date(),
      },
    });

    // Simulate Phase 0 of the encrypt script
    const connectors = await prisma.connector.findMany({
      select: { id: true, connectorType: true, oauthToken: true, config: true },
    });

    for (const conn of connectors) {
      const cfg = conn.config as Record<string, unknown> | null;
      if (cfg?.refreshToken && !conn.oauthToken) {
        const { refreshToken, ...rest } = cfg;
        await prisma.connector.update({
          where: { id: conn.id },
          data: {
            oauthToken: refreshToken as string,
            config: rest as Record<string, string>,
          },
        });
      }
    }

    // Verify: oauthToken has the value, config doesn't
    const result = await prisma.connector.findUnique({
      where: { connectorType: `${TEST_PREFIX}hubspot_migrate` },
    });
    expect(result!.oauthToken).toBe("oauth-refresh-token-in-config");
    const cfg = result!.config as Record<string, unknown>;
    expect(cfg.refreshToken).toBeUndefined();
    expect(cfg.expiresIn).toBe(3600);
  });

  it("zero-plaintext query returns all zeros after encryption", async () => {
    // After the encrypt step above, check our test rows
    const { Pool } = await import("pg");
    const pool = new Pool({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL });
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SET TRANSACTION READ ONLY");

      // Check gmail_connections for our test user
      const r1 = await client.query(
        `SELECT count(*) FROM gmail_connections WHERE "userId" = $1 AND "accessToken" IS NOT NULL AND "accessToken" NOT LIKE 'v1:%'`,
        [testUserId]
      );
      expect(parseInt(r1.rows[0].count)).toBe(0);

      const r2 = await client.query(
        `SELECT count(*) FROM gmail_connections WHERE "userId" = $1 AND "refreshToken" IS NOT NULL AND "refreshToken" NOT LIKE 'v1:%'`,
        [testUserId]
      );
      expect(parseInt(r2.rows[0].count)).toBe(0);

      await client.query("ROLLBACK");
    } finally {
      client.release();
      await pool.end();
    }
  });
});

describe("decrypt-tokens script logic (rollback)", () => {
  it("restores plaintext from encrypted values", async () => {
    // The gmail_connections row is currently encrypted from above
    const { decrypt } = await import("@/lib/crypto");

    const conn = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
      select: { id: true, userId: true, accessToken: true, refreshToken: true },
    });

    expect(isEncrypted(conn!.accessToken)).toBe(true);

    // Simulate decrypt script
    const ctxAccess: CryptoContext = {
      table: "gmail_connections",
      column: "accessToken",
      ownerId: conn!.userId,
    };
    const ctxRefresh: CryptoContext = {
      table: "gmail_connections",
      column: "refreshToken",
      ownerId: conn!.userId,
    };

    const plainAccess = decrypt(conn!.accessToken, ctxAccess);
    const plainRefresh = decrypt(conn!.refreshToken, ctxRefresh);

    await prisma.gmailConnection.update({
      where: { id: conn!.id },
      data: { accessToken: plainAccess, refreshToken: plainRefresh },
    });

    // Verify: back to plaintext
    const after = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(isEncrypted(after!.accessToken)).toBe(false);
    expect(after!.accessToken).toBe("plain-access-token");
    expect(after!.refreshToken).toBe("plain-refresh-token");
  });
});
