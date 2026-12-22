/**
 * Every address here is made up (.invalid never resolves), so nothing in this file can reach a real database,
 * not even when a guard is broken.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertLocalDatabase, assertTestDatabase, sameDatabase } from "./dbGuard.js";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const LOCAL = "postgresql://u:p@localhost:5432/fairsplit_test";
const NEON = "postgresql://u:p@ep-made-up-1.ap-southeast-1.aws.neon.tech/fairsplit";
const NEON_POOLED = "postgresql://u:p@ep-made-up-1-pooler.ap-southeast-1.aws.neon.tech/fairsplit?sslmode=require";
const REMOTE = "postgresql://u:hunter2@db.example.invalid:5432/live";

describe("API test database guard", () => {
  it("sees Neon's pooled and direct hosts as the same database", () => {
    expect(sameDatabase(NEON, NEON_POOLED)).toBe(true);
    expect(sameDatabase(NEON, NEON_POOLED.toUpperCase().replace("FAIRSPLIT", "fairsplit"))).toBe(true);
    expect(sameDatabase(NEON, NEON.replace("ep-made-up-1", "ep-made-up-2"))).toBe(false);
    expect(sameDatabase(NEON, NEON.replace("/fairsplit", "/other"))).toBe(false);
  });

  it.each([NEON, NEON_POOLED, NEON.replace("neon.tech", "NEON.TECH"), NEON.replace("neon.tech", "neon.tech:5432"), "postgresql://u:p#x@ep-made-up-1.neon.tech/db"])("refuses Neon even when DATABASE_URL is something else: %s", url => {
    expect(() => assertTestDatabase(url, [LOCAL])).toThrow(/Refusing.*Neon/);
    expect(() => assertTestDatabase(url, [])).toThrow(/Refusing.*Neon/);
  });

  it("refuses the DATABASE_URL database and allows a separate local one", () => {
    expect(() => assertTestDatabase(LOCAL, [`${LOCAL}?schema=public`])).toThrow(/Refusing.*same database/);
    expect(() => assertTestDatabase(LOCAL, [NEON, LOCAL.replace("fairsplit_test", "fairsplit")])).not.toThrow();
  });

  it("follows Prisma's ?host=, which overrides the host in the address", () => {
    expect(sameDatabase(REMOTE, "postgresql://u:p@localhost/live?host=db.example.invalid")).toBe(true);
    expect(() => assertTestDatabase("postgresql://u:p@localhost/live?host=db.example.invalid", [REMOTE])).toThrow(/Refusing.*same database/);
  });

  it("is what the API tests load first", async () => {
    vi.stubEnv("TEST_DATABASE_URL", NEON_POOLED);
    vi.stubEnv("DATABASE_URL", LOCAL);
    try {
      const guard = new URL("../../test/guard.ts", import.meta.url).href; // not a literal: test/ is outside the tsc build
      await expect(import(/* @vite-ignore */ guard)).rejects.toThrow(/Refusing.*Neon/);
    } finally { vi.unstubAllEnvs(); }
  });
});

describe("seed guard", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it.each(["postgresql://u:p@localhost:5432/fairsplit", "postgresql://u:p@127.0.0.1/fairsplit", "postgresql://u:p@LOCALHOST/fairsplit"])("allows %s", url => {
    expect(() => assertLocalDatabase(url, "db:seed")).not.toThrow();
  });

  it.each([undefined, "", "not a url", NEON, REMOTE, "postgresql://u:p@localhost.example.invalid/db", "postgresql://localhost:p@db.example.invalid/db", "postgresql://u:p@192.168.1.20/db",
    "postgresql://u:p@localhost/db?host=db.example.invalid", "postgresql://u:p@localhost/db?host=localhost&host=db.example.invalid"])("refuses %s", url => {
    expect(() => assertLocalDatabase(url, "db:seed")).toThrow(/Refusing to run db:seed/);
  });

  it.each([["db:seed", "prisma/seed.ts"], ["db:demo", "prisma/demo-seed.ts"]])("stops %s before it connects, without printing the password", (name, file) => {
    const r = spawnSync(process.execPath, ["--import", "tsx", file], { cwd: root, encoding: "utf8", env: { ...process.env, DATABASE_URL: REMOTE } });
    expect(r.stderr).toContain(`Refusing to run ${name}`);
    expect(r.stdout + r.stderr).not.toContain("hunter2");
    expect(r.status).toBe(1);
  }, 60_000);
});
