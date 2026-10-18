import { defineConfig } from "vitest/config";

// Also runs client/src/split.test.ts, which checks the client split preview matches src/lib/money.ts.
export default defineConfig({
  test: { include: ["src/**/*.test.ts", "../client/src/**/*.test.ts"] },
});
