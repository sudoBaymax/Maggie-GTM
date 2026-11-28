import "dotenv/config";
import { defineConfig } from "prisma/config";

// --- Database safety guard ---
// Only this project ref can run without restrictions.
const DEV_PROJECT_REF = "qpzqmoshtcupzptbcnno";

// Commands that never connect to the database — always allowed regardless of ref.
const NON_DB_COMMANDS = ["generate", "validate", "format", "version"];

// When ALLOW_PROD_MIGRATE=1, ONLY these commands are allowed on non-dev databases.
// Everything else (db execute, db push, migrate dev, migrate reset, migrate resolve,
// db pull, db seed, studio, etc.) is blocked.
const PROD_ALLOWED_COMMANDS = ["migrate deploy", "migrate status"];

function extractProjectRef(url: string | undefined, varName: string): string {
  if (!url) {
    throw new Error(`${varName} is not set. Refusing to continue.`);
  }
  // Supabase pooler: postgres.<ref>:password@host
  // Supabase direct: postgres:password@db.<ref>.supabase.co
  const poolerMatch = url.match(/postgres\.([a-z0-9]+):/);
  if (poolerMatch) return poolerMatch[1];
  const directMatch = url.match(/db\.([a-z0-9]+)\.supabase\.co/);
  if (directMatch) return directMatch[1];
  throw new Error(
    `Cannot extract Supabase project ref from ${varName}. Expected postgres.<ref>:... or db.<ref>.supabase.co format.`
  );
}

/**
 * Extract the Prisma subcommand from argv, ignoring flags.
 * e.g. ['node', 'prisma', '--schema', 'x', 'migrate', 'dev'] -> "migrate dev"
 *      ['node', 'prisma', '-v'] -> "version" (mapped below)
 *      ['node', 'prisma', 'generate'] -> "generate"
 */
function getSubcommand(): string {
  const args = process.argv.slice(2);
  // Strip flags (--anything, -x) and their values
  const positional: string[] = [];
  let skipNext = false;
  for (const arg of args) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    // Bare --version/-v with no subcommand is a non-DB command.
    // But "migrate dev --help" should still parse as "migrate dev".
    // Handle bare version/help only if no positional args seen yet.
    if ((arg === "-v" || arg === "--version") && positional.length === 0) {
      return "version";
    }
    if ((arg === "-h" || arg === "--help") && positional.length === 0) {
      return "version";
    }
    // Skip flags that aren't the bare version/help
    if (arg === "-h" || arg === "--help" || arg === "-v" || arg === "--version") {
      continue;
    }
    if (arg.startsWith("--")) {
      // Flags like --schema, --name take a value
      skipNext = true;
      continue;
    }
    if (arg.startsWith("-")) {
      continue;
    }
    positional.push(arg.toLowerCase());
  }
  // e.g. ["migrate", "dev"] -> "migrate dev"
  return positional.join(" ");
}

function enforceGuard(): void {
  const subcommand = getSubcommand();

  // Non-DB commands are always safe.
  if (NON_DB_COMMANDS.some((cmd) => subcommand === cmd || subcommand.startsWith(cmd + " "))) {
    return;
  }

  // Everything else might touch the database. Check the refs.
  const databaseUrl = process.env["DATABASE_URL"];
  const directUrl = process.env["DIRECT_URL"];

  const dbRef = extractProjectRef(databaseUrl, "DATABASE_URL");
  const directRef = extractProjectRef(directUrl, "DIRECT_URL");

  if (dbRef !== directRef) {
    throw new Error(
      `DATABASE_URL (ref: ${dbRef}) and DIRECT_URL (ref: ${directRef}) point to different projects. Fix your .env.`
    );
  }

  // Dev project: everything allowed.
  if (dbRef === DEV_PROJECT_REF) {
    return;
  }

  // Non-dev project: check authorization.
  const allowProd = process.env["ALLOW_PROD_MIGRATE"] === "1";

  if (!allowProd) {
    throw new Error(
      [
        `Refusing to run against non-dev database (project ref: ${dbRef}).`,
        `Dev project ref: ${DEV_PROJECT_REF}.`,
        `To run migrate deploy on production: set ALLOW_PROD_MIGRATE=1.`,
        `Only "migrate deploy" and "migrate status" are ever allowed on non-dev databases.`,
      ].join("\n")
    );
  }

  // ALLOW_PROD_MIGRATE=1 is set. Only the allowlisted commands may run.
  const isAllowed = PROD_ALLOWED_COMMANDS.some(
    (cmd) => subcommand === cmd || subcommand.startsWith(cmd + " ")
  );

  if (!isAllowed) {
    throw new Error(
      `ALLOW_PROD_MIGRATE=1 does not permit "${subcommand}". Only "migrate deploy" and "migrate status" are allowed on non-dev databases.`
    );
  }

  console.log(
    `[guard] Running "${subcommand}" against non-dev database (ref: ${dbRef}) with ALLOW_PROD_MIGRATE=1.`
  );
}

enforceGuard();

// --- Prisma config ---
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["DIRECT_URL"] || process.env["DATABASE_URL"],
  },
});
