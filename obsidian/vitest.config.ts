import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // The obsidian package is types only; the application is the module.
    alias: {
      obsidian: fileURLToPath(new URL("test/obsidian.ts", import.meta.url)),
    },
  },
  test: { testTimeout: 30_000 },
});
