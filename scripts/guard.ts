import { DEV_PROJECT_REF } from "../src/lib/constants";

/**
 * Extract the Supabase project ref from a connection URL.
 */
function extractRef(url: string): string | null {
  const match = url.match(/postgres\.([a-z0-9]+):/);
  return match?.[1] || null;
}

/**
 * Check if the script is targeting the dev database.
 * If not, require CONFIRM_PROD=1 and print what will happen.
 * Returns the ref for logging.
 */
export function guardProdExecution(scriptName: string): string {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL is not set. Aborting.");
    process.exit(1);
  }

  const ref = extractRef(dbUrl);
  if (!ref) {
    console.error(
      "Cannot extract Supabase project ref from DATABASE_URL. Aborting."
    );
    process.exit(1);
  }

  if (ref === DEV_PROJECT_REF) {
    return ref;
  }

  // Non-dev database: require explicit confirmation
  if (process.env.CONFIRM_PROD !== "1") {
    console.error(
      [
        `${scriptName}: target database is NOT dev (ref: ${ref}).`,
        `Dev ref: ${DEV_PROJECT_REF}.`,
        `To run against a non-dev database, set CONFIRM_PROD=1.`,
        `Aborting.`,
      ].join("\n")
    );
    process.exit(1);
  }

  console.log(`[${scriptName}] Running against non-dev database (ref: ${ref}) with CONFIRM_PROD=1.`);
  return ref;
}
