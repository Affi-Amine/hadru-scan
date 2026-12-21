import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    testTimeout: 30_000,
    // Hermetic secret scans: a gitleaks on the machine's PATH is hidden (see hideGitleaksFromPath).
    setupFiles: ["src/scan/test-helpers.setup.ts"],
  },
});
