import { defineConfig } from "vitest/config";

// API integration tests (npm run test:api). One database, so files run one at a time.
export default defineConfig({
  test: {
    include: ["test/**/*.api.test.ts"],
    setupFiles: ["test/guard.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
