/**
 * MFA reset script: disables MFA for a locked-out user.
 * Use when the ENCRYPTION_KEY is lost and a user can't generate TOTP codes.
 *
 * Usage:
 *   npx tsx scripts/reset-mfa.ts <email>
 *
 * For production:
 *   read -s DB_URL
 *   DATABASE_URL="$DB_URL" DIRECT_URL="$DB_URL" npx tsx scripts/reset-mfa.ts user@magnihq.com
 *   unset DB_URL
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npx tsx scripts/reset-mfa.ts <email>");
    process.exit(1);
  }

  if (!email.endsWith("@magnihq.com")) {
    console.error("Only @magnihq.com accounts are supported.");
    process.exit(1);
  }

  const adapter = new PrismaPg({ connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL! });
  const prisma = new PrismaClient({ adapter });

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, mfaEnabled: true },
  });

  if (!user) {
    console.error(`User not found: ${email}`);
    process.exit(1);
  }

  if (!user.mfaEnabled) {
    console.log(`MFA is already disabled for ${email}.`);
    process.exit(0);
  }

  await prisma.user.update({
    where: { email },
    data: { mfaEnabled: false, mfaSecret: null },
  });

  console.log(`MFA disabled for ${user.name} (${email}).`);
  console.log("They can sign in without MFA and re-enable it in Settings.");

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error("Reset failed:", err.message);
  process.exit(1);
});
