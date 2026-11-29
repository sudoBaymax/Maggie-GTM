import { defineConfig } from "vitest/config";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    globals: true,
    testTimeout: 30000,
    fileParallelism: false,
    // Load .env.development for tests if it exists, otherwise .env
    // Unit tests mock everything so env values don't matter for them
    envFile: [".env.development", ".env"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
