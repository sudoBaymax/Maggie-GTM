import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { isEncrypted } from "@/lib/crypto";
import { assertDevDatabase, setTestEncryptionKey } from "./helpers";

// Use a UNIQUE prefix so other test files' cleanup can't interfere
const SCRIPT_PREFIX = "test_script_";
import { Pool } from "pg";
import { execSync } from "child_process";

/**
 * Tests that run the REAL encrypt-tokens and decrypt-tokens scripts
 * as subprocesses against the dev database.
 */

let prisma: PrismaClient;
let testUserId: string;

function runScript(name: string) {
  execSync(`npx tsx scripts/${name}.ts`, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL!,
      DIRECT_URL: process.env.DATABASE_URL!, // Use same connection for consistency
      ENCRYPTION_KEY: process.env.ENCRYPTION_KEY!,
    },
    stdio: "pipe",
    timeout: 30000,
  });
}

beforeAll(async () => {
  assertDevDatabase();
  setTestEncryptionKey();

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  prisma = new PrismaClient({ adapter });

  testUserId = `${SCRIPT_PREFIX}scripts_${Date.now()}`;
  await prisma.user.create({
    data: {
      id: testUserId,
      name: `${SCRIPT_PREFIX}Script Test User`,
      email: `${SCRIPT_PREFIX}scripts_${Date.now()}@magnihq.com`,
    },
  });

  // Create plaintext rows for the encrypt script to find
  await prisma.gmailConnection.create({
    data: {
      userId: testUserId,
      email: `${SCRIPT_PREFIX}scripts@magnihq.com`,
      accessToken: "plain-access-token-for-script",
      refreshToken: "plain-refresh-token-for-script",
      expiresAt: new Date(Date.now() + 3600000),
      scopes: ["gmail.send"],
    },
  });

  // Create a connector with refreshToken inside config (pre-migration shape)
  await prisma.connector.create({
    data: {
      connectorType: `${SCRIPT_PREFIX}hubspot_migrate`,
      apiKey: "plain-hubspot-api-key",
      config: {
        refreshToken: "oauth-refresh-in-config",
        expiresIn: 3600,
        tokenType: "Bearer",
      },
      status: "CONNECTED",
      connectedById: testUserId,
      connectedAt: new Date(),
    },
  });

  // Disconnect so the scripts' connections see committed data
  await prisma.$disconnect();
});

afterAll(async () => {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  const cleanup = new PrismaClient({ adapter });

  await cleanup.connector.deleteMany({
    where: { connectorType: { startsWith: SCRIPT_PREFIX } },
  });
  await cleanup.gmailConnection.deleteMany({
    where: { userId: testUserId },
  });
  await cleanup.user.deleteMany({
    where: { id: { startsWith: `${SCRIPT_PREFIX}scripts` } },
  });
  await cleanup.$disconnect();
});

describe("encrypt-tokens.ts (real script)", () => {
  it("encrypts plaintext, skips already-encrypted, and moves config.refreshToken", () => {
    runScript("encrypt-tokens");
  });

  it("produced encrypted values in the database", async () => {
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    const check = new PrismaClient({ adapter });

    const gc = await check.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(gc).not.toBeNull();
    expect(isEncrypted(gc!.accessToken)).toBe(true);
    expect(isEncrypted(gc!.refreshToken)).toBe(true);

    const conn = await check.connector.findUnique({
      where: { connectorType: `${SCRIPT_PREFIX}hubspot_migrate` },
    });
    expect(conn).not.toBeNull();
    expect(isEncrypted(conn!.apiKey!)).toBe(true);
    expect(conn!.oauthToken).not.toBeNull();
    expect(isEncrypted(conn!.oauthToken!)).toBe(true);
    const cfg = conn!.config as Record<string, unknown>;
    expect(cfg.refreshToken).toBeUndefined();
    expect(cfg.expiresIn).toBe(3600);

    await check.$disconnect();
  });

  it("is idempotent: running again changes nothing", async () => {
    const adapter1 = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    const check1 = new PrismaClient({ adapter: adapter1 });
    const before = await check1.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    const accessBefore = before!.accessToken;
    await check1.$disconnect();

    // Run again
    runScript("encrypt-tokens");

    const adapter2 = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    const check2 = new PrismaClient({ adapter: adapter2 });
    const after = await check2.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(after).not.toBeNull();
    expect(after!.accessToken).toBe(accessBefore);
    await check2.$disconnect();
  });

  it("zero-plaintext query returns all zeros", async () => {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      await client.query("SET TRANSACTION READ ONLY");

      const checks = [
        { table: "gmail_connections", col: "accessToken" },
        { table: "gmail_connections", col: "refreshToken" },
        { table: "connectors", col: "apiKey" },
        { table: "connectors", col: "oauthToken" },
      ];

      for (const { table, col } of checks) {
        const r = await client.query(
          `SELECT count(*) FROM "${table}" WHERE "${col}" IS NOT NULL AND "${col}" NOT LIKE 'v1:%'`
        );
        expect(parseInt(r.rows[0].count)).toBe(0);
      }

      await client.query("ROLLBACK");
    } finally {
      client.release();
      await pool.end();
    }
  });
});

describe("decrypt-tokens.ts (real script — rollback)", () => {
  it("restores plaintext from encrypted values", () => {
    runScript("decrypt-tokens");
  });

  it("database contains plaintext after rollback", async () => {
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
    const check = new PrismaClient({ adapter });

    const gc = await check.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(gc).not.toBeNull();
    expect(isEncrypted(gc!.accessToken)).toBe(false);
    expect(gc!.accessToken).toBe("plain-access-token-for-script");
    expect(gc!.refreshToken).toBe("plain-refresh-token-for-script");

    const conn = await check.connector.findUnique({
      where: { connectorType: `${SCRIPT_PREFIX}hubspot_migrate` },
    });
    expect(conn).not.toBeNull();
    expect(isEncrypted(conn!.apiKey!)).toBe(false);
    expect(conn!.apiKey).toBe("plain-hubspot-api-key");
    expect(conn!.oauthToken).toBe("oauth-refresh-in-config");

    await check.$disconnect();
  });
});
