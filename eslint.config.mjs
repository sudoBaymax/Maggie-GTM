import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    ".claude/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // Block direct imports of prismaBase from application code.
    // Only prisma.ts and prisma-encryption.ts may use it.
    files: ["src/**/*.ts", "src/**/*.tsx", "scripts/**/*.ts"],
    ignores: ["src/lib/prisma.ts", "src/lib/prisma-encryption.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "@/lib/prisma",
          importNames: ["prismaBase"],
          message: "Import 'prisma' instead. prismaBase bypasses encryption.",
        }],
        patterns: [{
          group: ["**/prisma"],
          importNames: ["prismaBase"],
          message: "Import 'prisma' instead. prismaBase bypasses encryption.",
        }],
      }],
    },
  },
]);

export default eslintConfig;
