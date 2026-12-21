import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    // No tests until T1.1.
    passWithNoTests: true,
    // Screen tests share the CPU with every other test file, so a slow machine can pass 5s on a test that does not hang.
    testTimeout: 15_000,
  },
});
