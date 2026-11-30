import { encrypt, decrypt, isEncrypted, type CryptoContext } from "./crypto";
import { PrismaClient, Prisma } from "@/generated/prisma/client";

/**
 * Encrypted field definitions: which columns on which tables hold secrets,
 * and how to find the ownerId for AAD binding.
 */
interface EncryptedFieldDef {
  table: string; // DB table name (for AAD)
  column: string; // DB column name (for AAD)
  field: string; // Prisma field name (may differ from column)
  ownerField: string; // Prisma field containing the ownerId
}

const ENCRYPTED_FIELDS: Record<string, EncryptedFieldDef[]> = {
  account: [
    { table: "accounts", column: "access_token", field: "access_token", ownerField: "userId" },
    { table: "accounts", column: "refresh_token", field: "refresh_token", ownerField: "userId" },
    { table: "accounts", column: "id_token", field: "id_token", ownerField: "userId" },
  ],
  gmailConnection: [
    { table: "gmail_connections", column: "accessToken", field: "accessToken", ownerField: "userId" },
    { table: "gmail_connections", column: "refreshToken", field: "refreshToken", ownerField: "userId" },
  ],
  user: [
    { table: "users", column: "mfaSecret", field: "mfaSecret", ownerField: "id" },
  ],
  connector: [
    { table: "connectors", column: "apiKey", field: "apiKey", ownerField: "connectorType" },
    { table: "connectors", column: "oauthToken", field: "oauthToken", ownerField: "connectorType" },
  ],
};

/**
 * Get the ownerId from the operation args.
 * For writes: look in data, then where, then create (for upserts).
 * For reads: look in where, then fall back to looking up the record.
 */
function getOwnerId(
  modelName: string,
  fields: EncryptedFieldDef[],
  args: Record<string, unknown>
): string | null {
  const ownerField = fields[0].ownerField;

  // For User model, the owner IS the record itself
  if (modelName === "user" && ownerField === "id") {
    // On update/findUnique: where.id
    const where = args.where as Record<string, unknown> | undefined;
    if (where?.id) return where.id as string;
    // On create: data.id (pre-generated) — but we reject mfaSecret on create
    const data = args.data as Record<string, unknown> | undefined;
    if (data?.id) return data.id as string;
    return null;
  }

  // Check data (for create/update)
  const data = args.data as Record<string, unknown> | undefined;
  if (data?.[ownerField]) return data[ownerField] as string;

  // Check where (for update/findUnique)
  const where = args.where as Record<string, unknown> | undefined;
  if (where?.[ownerField]) return where[ownerField] as string;

  // Check create branch of upsert
  const create = args.create as Record<string, unknown> | undefined;
  if (create?.[ownerField]) return create[ownerField] as string;

  // Check update branch of upsert
  const update = args.update as Record<string, unknown> | undefined;
  if (update?.[ownerField]) return update[ownerField] as string;

  return null;
}

/**
 * Check if any encrypted fields are present in the data.
 */
function hasEncryptedFields(
  fields: EncryptedFieldDef[],
  data: Record<string, unknown> | undefined
): boolean {
  if (!data) return false;
  return fields.some((f) => data[f.field] != null);
}

/**
 * Encrypt fields in a data object.
 */
function encryptFields(
  fields: EncryptedFieldDef[],
  data: Record<string, unknown>,
  ownerId: string
): Record<string, unknown> {
  const result = { ...data };
  for (const f of fields) {
    const value = result[f.field];
    if (typeof value === "string" && !isEncrypted(value)) {
      const ctx: CryptoContext = { table: f.table, column: f.column, ownerId };
      result[f.field] = encrypt(value, ctx);
    }
  }
  return result;
}

/**
 * Decrypt fields in a result object.
 * If decryption fails (wrong key, corrupted data), mark the field with a
 * sentinel so callers can show "Re-enter this key" instead of crashing.
 */
export const DECRYPTION_FAILED = "__DECRYPTION_FAILED__";

function decryptFields(
  fields: EncryptedFieldDef[],
  record: Record<string, unknown>,
  ownerId: string
): Record<string, unknown> {
  const result = { ...record };
  for (const f of fields) {
    const value = result[f.field];
    if (typeof value === "string") {
      const ctx: CryptoContext = { table: f.table, column: f.column, ownerId };
      try {
        result[f.field] = decrypt(value, ctx);
      } catch {
        result[f.field] = DECRYPTION_FAILED;
      }
    }
  }
  return result;
}

/**
 * Decrypt an array of results, extracting ownerId from each record.
 */
function decryptResultArray(
  fields: EncryptedFieldDef[],
  records: Record<string, unknown>[]
): Record<string, unknown>[] {
  const ownerField = fields[0].ownerField;
  return records.map((record) => {
    const ownerId = record[ownerField] as string | undefined;
    if (!ownerId) return record; // Can't decrypt without owner
    return decryptFields(fields, record, ownerId);
  });
}

/**
 * Build a Prisma client extension that transparently encrypts/decrypts
 * sensitive fields on Account, GmailConnection, User, and Connector.
 *
 * Usage: const prisma = new PrismaClient().$extends(encryptionExtension)
 */
export function buildEncryptionExtension(baseClient: PrismaClient) {
  return Prisma.defineExtension({
    name: "field-encryption",
    query: {
      account: buildModelHandlers("account", baseClient),
      gmailConnection: buildModelHandlers("gmailConnection", baseClient),
      user: buildModelHandlers("user", baseClient),
      connector: buildModelHandlers("connector", baseClient),
    },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildModelHandlers(modelName: string, baseClient: PrismaClient): Record<string, any> {
  const fields = ENCRYPTED_FIELDS[modelName];
  if (!fields) return {};

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async create({ args, query }: { args: any; query: any }) {
      // Reject mfaSecret on user create (ownerId = id doesn't exist yet)
      if (modelName === "user" && args.data?.mfaSecret) {
        throw new Error(
          "mfaSecret cannot be set during user creation. Use update after the user exists."
        );
      }

      const ownerId = getOwnerId(modelName, fields, args);
      if (hasEncryptedFields(fields, args.data) && !ownerId) {
        throw new Error(
          `Cannot encrypt ${modelName}: ownerId not found in create data`
        );
      }
      if (ownerId && args.data) {
        args = { ...args, data: encryptFields(fields, args.data, ownerId) };
      }
      const result = await query(args);
      if (result) {
        const rid = result[fields[0].ownerField] || ownerId;
        if (rid) return decryptFields(fields, result, rid);
      }
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async update({ args, query }: { args: any; query: any }) {
      let ownerId = getOwnerId(modelName, fields, args);

      // If ownerId not in args, look it up from the existing record
      if (!ownerId && hasEncryptedFields(fields, args.data)) {
        ownerId = await lookupOwner(modelName, fields, args.where, baseClient);
      }

      if (hasEncryptedFields(fields, args.data) && !ownerId) {
        throw new Error(
          `Cannot encrypt ${modelName}: ownerId not found for update`
        );
      }

      if (ownerId && args.data) {
        args = { ...args, data: encryptFields(fields, args.data, ownerId) };
      }
      const result = await query(args);
      if (result) {
        const rid = result[fields[0].ownerField] || ownerId;
        if (rid) return decryptFields(fields, result, rid);
      }
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async upsert({ args, query }: { args: any; query: any }) {
      const ownerId = getOwnerId(modelName, fields, args);

      if (!ownerId) {
        throw new Error(
          `Cannot encrypt ${modelName}: ownerId not found for upsert`
        );
      }

      if (args.create) {
        args = {
          ...args,
          create: encryptFields(fields, args.create, ownerId),
        };
      }
      if (args.update) {
        args = {
          ...args,
          update: encryptFields(fields, args.update, ownerId),
        };
      }
      const result = await query(args);
      if (result) {
        const rid = result[fields[0].ownerField] || ownerId;
        if (rid) return decryptFields(fields, result, rid);
      }
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async findUnique({ args, query }: { args: any; query: any }) {
      const result = await query(args);
      if (!result) return result;
      const ownerId =
        result[fields[0].ownerField] ||
        getOwnerId(modelName, fields, args);
      if (ownerId) return decryptFields(fields, result, ownerId);
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async findFirst({ args, query }: { args: any; query: any }) {
      const result = await query(args);
      if (!result) return result;
      const ownerId = result[fields[0].ownerField];
      if (ownerId) return decryptFields(fields, result, ownerId);
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async findMany({ args, query }: { args: any; query: any }) {
      const results = await query(args);
      if (!Array.isArray(results)) return results;
      return decryptResultArray(fields, results);
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async findUniqueOrThrow({ args, query }: { args: any; query: any }) {
      const result = await query(args);
      const ownerId = result[fields[0].ownerField];
      if (ownerId) return decryptFields(fields, result, ownerId);
      return result;
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async findFirstOrThrow({ args, query }: { args: any; query: any }) {
      const result = await query(args);
      const ownerId = result[fields[0].ownerField];
      if (ownerId) return decryptFields(fields, result, ownerId);
      return result;
    },

    // createMany and updateMany: these return counts, not records,
    // so we can't decrypt results. But we must encrypt inputs.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async createMany({ args, query }: { args: any; query: any }) {
      if (Array.isArray(args.data)) {
        args = {
          ...args,
          data: args.data.map((item: Record<string, unknown>) => {
            const ownerId = item[fields[0].ownerField] as string;
            if (!ownerId && hasEncryptedFields(fields, item)) {
              throw new Error(
                `Cannot encrypt ${modelName}: ownerId missing in createMany row`
              );
            }
            return ownerId ? encryptFields(fields, item, ownerId) : item;
          }),
        };
      }
      return query(args);
    },

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async updateMany({ args, query }: { args: any; query: any }) {
      // updateMany can't reliably determine ownerId per row.
      // Block it if it tries to set encrypted fields.
      if (hasEncryptedFields(fields, args.data)) {
        throw new Error(
          `Cannot use updateMany to set encrypted fields on ${modelName}. Use individual updates.`
        );
      }
      return query(args);
    },
  };
}

/**
 * Look up the ownerId for an existing record when it's not in the args.
 * Uses the base (unextended) Prisma client to avoid recursing through the extension.
 */
async function lookupOwner(
  modelName: string,
  fields: EncryptedFieldDef[],
  where: Record<string, unknown>,
  baseClient: PrismaClient
): Promise<string | null> {
  const ownerField = fields[0].ownerField;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const record = await (baseClient as any)[modelName].findFirst({
    where,
    select: { [ownerField]: true },
  });

  return record?.[ownerField] || null;
}
