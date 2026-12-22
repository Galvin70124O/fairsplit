/**
 * Runs before every API test file. API tests write to a real database, so they only run against
 * TEST_DATABASE_URL and refuse to start if it points at the same database as DATABASE_URL
 * (from the environment or from the repo's .env, which holds the live Neon URL).
 */
import fs from "node:fs";
import dotenv from "dotenv";

const testUrl = process.env.TEST_DATABASE_URL;
const fromEnvFile = (() => {
  try { return dotenv.parse(fs.readFileSync(new URL("../../.env", import.meta.url))).DATABASE_URL; } catch { return undefined; }
})();
const live = [process.env.DATABASE_URL, fromEnvFile].filter((u): u is string => !!u);
/** host + database name, so the same database is caught even if the URL is written differently. */
const identity = (u: string) => { try { const x = new URL(u); return `${x.hostname}:${x.port || 5432}${x.pathname}`; } catch { return u; } };

if (testUrl) {
  if (live.some(u => u === testUrl || identity(u) === identity(testUrl))) {
    throw new Error("Refusing to run API tests: TEST_DATABASE_URL points at the same database as DATABASE_URL. Use a separate, disposable database.");
  }
  // Prisma reads DATABASE_URL when the client is created, so set it before the app is imported.
  process.env.DATABASE_URL = testUrl;
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET ||= "api-test-secret";
  process.env.AUTH_RATE_LIMIT ||= "1000"; // tests log in a lot; the limiter itself is tested separately
  process.env.DEMO_MAX_ACTIVE = "10000"; // test runs pile up demos; the cap test sets its own
  process.env.DEMO_WRITE_LIMIT ||= "1000";
  process.env.DEMO_STARTS_PER_HOUR = "5"; // pinned, so a developer's own .env can't change what the tests expect
  process.env.DEMO_STARTS_PER_DAY = "10";
  process.env.ADMIN_EMAILS = "api-admin@test.local"; // the admin account the demo-mode tests sign in as
} else {
  console.warn("API tests skipped: set TEST_DATABASE_URL to a disposable Postgres database to run them (never the live one).");
}

export const apiTestsEnabled = !!testUrl;
