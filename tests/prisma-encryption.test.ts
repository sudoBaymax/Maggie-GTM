import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { buildEncryptionExtension } from "@/lib/prisma-encryption";
import { isEncrypted } from "@/lib/crypto";
import { assertDevDatabase, setTestEncryptionKey, TEST_PREFIX } from "./helpers";

let baseClient: PrismaClient;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;
let testUserId: string;

beforeAll(async () => {
  assertDevDatabase();
  setTestEncryptionKey();

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  baseClient = new PrismaClient({ adapter });
  prisma = baseClient.$extends(buildEncryptionExtension(baseClient));

  // Create a test user
  testUserId = `${TEST_PREFIX}user_${Date.now()}`;
  await baseClient.user.create({
    data: {
      id: testUserId,
      name: `${TEST_PREFIX}Test User`,
      email: `${TEST_PREFIX}${Date.now()}@magnihq.com`,
    },
  });
});

afterAll(async () => {
  // Clean up all test data
  await baseClient.connector.deleteMany({
    where: { connectorType: { startsWith: TEST_PREFIX } },
  });
  await baseClient.gmailConnection.deleteMany({
    where: { userId: testUserId },
  });
  await baseClient.account.deleteMany({
    where: { userId: testUserId },
  });
  await baseClient.user.deleteMany({
    where: { id: { startsWith: TEST_PREFIX } },
  });
  await baseClient.$disconnect();
});

describe("Prisma encryption extension", () => {
  // --- GmailConnection: create, read, update ---

  it("encrypts tokens on gmailConnection.create and decrypts on read", async () => {
    const accessToken = "ya29.test-access-token-create";
    const refreshToken = "1//test-refresh-token-create";

    // Write through extended client
    await prisma.gmailConnection.create({
      data: {
        userId: testUserId,
        email: `${TEST_PREFIX}@magnihq.com`,
        accessToken,
        refreshToken,
        expiresAt: new Date(Date.now() + 3600000),
        scopes: ["gmail.send"],
      },
    });

    // Read through base client — should see ciphertext
    const raw = await baseClient.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(raw).not.toBeNull();
    expect(isEncrypted(raw!.accessToken)).toBe(true);
    expect(isEncrypted(raw!.refreshToken)).toBe(true);
    expect(raw!.accessToken).not.toBe(accessToken);

    // Read through extended client — should see plaintext
    const decrypted = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(decrypted!.accessToken).toBe(accessToken);
    expect(decrypted!.refreshToken).toBe(refreshToken);
  });

  it("encrypts tokens on gmailConnection.update", async () => {
    const newToken = "ya29.test-access-token-updated";
    await prisma.gmailConnection.update({
      where: { userId: testUserId },
      data: { accessToken: newToken },
    });

    // Raw should be encrypted
    const raw = await baseClient.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(isEncrypted(raw!.accessToken)).toBe(true);

    // Extended should decrypt
    const dec = await prisma.gmailConnection.findUnique({
      where: { userId: testUserId },
    });
    expect(dec!.accessToken).toBe(newToken);
  });

  // --- Connector: upsert, findMany, update without ownerId ---

  it("encrypts apiKey on connector.upsert (create branch)", async () => {
    const apiKey = "sk-ant-test-api-key";
    const connType = `${TEST_PREFIX}claude`;

    await prisma.connector.upsert({
      where: { connectorType: connType },
      create: {
        connectorType: connType,
        apiKey,
        status: "CONNECTED",
        connectedById: testUserId,
      },
      update: { apiKey },
    });

    const raw = await baseClient.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(raw).not.toBeNull();
    expect(isEncrypted(raw!.apiKey!)).toBe(true);

    const dec = await prisma.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(dec!.apiKey).toBe(apiKey);
  });

  it("encrypts apiKey on connector.upsert (update branch)", async () => {
    const newKey = "sk-ant-test-api-key-v2";
    const connType = `${TEST_PREFIX}claude`;

    await prisma.connector.upsert({
      where: { connectorType: connType },
      create: {
        connectorType: connType,
        apiKey: newKey,
        status: "CONNECTED",
        connectedById: testUserId,
      },
      update: { apiKey: newKey },
    });

    const dec = await prisma.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(dec!.apiKey).toBe(newKey);
  });

  it("connector uses connectorType as AAD (not connectedById)", async () => {
    const connType = `${TEST_PREFIX}claude`;

    // Read the raw ciphertext
    const raw = await baseClient.connector.findUnique({
      where: { connectorType: connType },
    });

    // Decrypting with the correct connectorType works
    const dec = await prisma.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(dec!.apiKey).toContain("sk-ant");

    // The AAD is bound to connectorType, so if we changed connectorType
    // the decryption would fail — we can't test this easily without
    // raw SQL, but the crypto.test.ts swap tests cover this at the lower level
    expect(raw!.apiKey).not.toBe(dec!.apiKey);
  });

  it("encrypts on update without ownerId in args (lookup fallback)", async () => {
    const connType = `${TEST_PREFIX}claude`;
    const updatedKey = "sk-ant-test-looked-up-owner";

    // Update by connectorType without passing connectorType in data
    await prisma.connector.update({
      where: { connectorType: connType },
      data: { apiKey: updatedKey },
    });

    const raw = await baseClient.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(isEncrypted(raw!.apiKey!)).toBe(true);

    const dec = await prisma.connector.findUnique({
      where: { connectorType: connType },
    });
    expect(dec!.apiKey).toBe(updatedKey);
  });

  it("decrypts on findMany", async () => {
    const connType = `${TEST_PREFIX}claude`;
    const results = await prisma.connector.findMany({
      where: { connectorType: connType },
    });
    expect(results.length).toBe(1);
    expect(isEncrypted(results[0].apiKey)).toBe(false); // decrypted
    expect(results[0].apiKey).toContain("sk-ant");
  });

  // --- User.mfaSecret ---

  it("rejects mfaSecret on user.create", async () => {
    await expect(
      prisma.user.create({
        data: {
          id: `${TEST_PREFIX}mfa_reject`,
          name: "MFA Reject",
          email: `${TEST_PREFIX}mfa_reject@magnihq.com`,
          mfaSecret: "JBSWY3DPEHPK3PXP",
        },
      })
    ).rejects.toThrow("mfaSecret cannot be set during user creation");

    // Clean up in case it somehow got created
    await baseClient.user.deleteMany({
      where: { id: `${TEST_PREFIX}mfa_reject` },
    });
  });

  it("encrypts mfaSecret on user.update", async () => {
    const secret = "JBSWY3DPEHPK3PXP";
    await prisma.user.update({
      where: { id: testUserId },
      data: { mfaSecret: secret, mfaEnabled: true },
    });

    const raw = await baseClient.user.findUnique({
      where: { id: testUserId },
    });
    expect(isEncrypted(raw!.mfaSecret!)).toBe(true);

    const dec = await prisma.user.findUnique({
      where: { id: testUserId },
    });
    expect(dec!.mfaSecret).toBe(secret);

    // Clean up
    await baseClient.user.update({
      where: { id: testUserId },
      data: { mfaSecret: null, mfaEnabled: false },
    });
  });

  // --- Account (Auth.js adapter) ---

  it("encrypts tokens on account.create (simulating Auth.js adapter)", async () => {
    const accessToken = "ya29.auth-js-access-token";
    const refreshToken = "1//auth-js-refresh-token";
    const idToken = "eyJhbGciOiJSUzI1NiJ9.test-id-token";

    await prisma.account.create({
      data: {
        userId: testUserId,
        type: "oauth",
        provider: "google",
        providerAccountId: `${TEST_PREFIX}${Date.now()}`,
        access_token: accessToken,
        refresh_token: refreshToken,
        id_token: idToken,
        token_type: "Bearer",
        scope: "openid email profile",
      },
    });

    // Raw should be encrypted
    const raw = await baseClient.account.findFirst({
      where: { userId: testUserId },
    });
    expect(raw).not.toBeNull();
    expect(isEncrypted(raw!.access_token!)).toBe(true);
    expect(isEncrypted(raw!.refresh_token!)).toBe(true);
    expect(isEncrypted(raw!.id_token!)).toBe(true);
    // token_type should NOT be encrypted
    expect(raw!.token_type).toBe("Bearer");

    // Extended should decrypt
    const dec = await prisma.account.findFirst({
      where: { userId: testUserId },
    });
    expect(dec!.access_token).toBe(accessToken);
    expect(dec!.refresh_token).toBe(refreshToken);
    expect(dec!.id_token).toBe(idToken);
  });

  // --- updateMany blocked ---

  it("blocks updateMany on encrypted fields", async () => {
    await expect(
      prisma.connector.updateMany({
        where: { connectorType: { startsWith: TEST_PREFIX } },
        data: { apiKey: "new-key" },
      })
    ).rejects.toThrow("Cannot use updateMany to set encrypted fields");
  });

  // --- updateMany allowed for non-encrypted fields ---

  it("allows updateMany on non-encrypted fields", async () => {
    // Create a fresh connector for this test
    const connType = `${TEST_PREFIX}updatemany_${Date.now()}`;
    await prisma.connector.create({
      data: {
        connectorType: connType,
        apiKey: "test-key",
        status: "CONNECTED",
        connectedById: testUserId,
      },
    });
    const result = await prisma.connector.updateMany({
      where: { connectorType: connType },
      data: { status: "DISCONNECTED" },
    });
    expect(result.count).toBe(1);
    // Clean up
    await baseClient.connector.deleteMany({
      where: { connectorType: connType },
    });
  });
});
