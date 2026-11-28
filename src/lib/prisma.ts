import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { buildEncryptionExtension } from "./prisma-encryption";

function makeBaseClient(): PrismaClient {
  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
  return new PrismaClient({ adapter });
}

function makeClient() {
  const base = makeBaseClient();
  return { base, extended: base.$extends(buildEncryptionExtension(base)) };
}

type ExtendedPrismaClient = ReturnType<typeof makeClient>["extended"];

const globalForPrisma = globalThis as unknown as {
  prismaBase: PrismaClient | undefined;
  prisma: ExtendedPrismaClient | undefined;
};

const cached =
  globalForPrisma.prismaBase && globalForPrisma.prisma
    ? { base: globalForPrisma.prismaBase, extended: globalForPrisma.prisma }
    : makeClient();

/**
 * Base Prisma client WITHOUT encryption extension.
 * Used only by the encryption extension for ownerId lookups.
 * Never import in application code — use `prisma` instead.
 */
export const prismaBase: PrismaClient = cached.base;

/**
 * Extended Prisma client WITH encryption.
 * All application code should use this.
 */
export const prisma: ExtendedPrismaClient = cached.extended;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaBase = prismaBase;
  globalForPrisma.prisma = prisma;
}
