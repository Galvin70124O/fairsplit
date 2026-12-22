import { afterEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { signToken, verifyToken } from "./token.js";

afterEach(() => { vi.unstubAllEnvs(); });
const env = (vars: Record<string, string>) => { for (const [k, v] of Object.entries({ NODE_ENV: "", RENDER: "", JWT_SECRET: "", ...vars })) vi.stubEnv(k, v); };

describe("session signing key", () => {
  it.each([
    ["missing, NODE_ENV=production", { NODE_ENV: "production" }],
    ["missing, on Render", { RENDER: "true" }],
    ["blank", { NODE_ENV: "production", JWT_SECRET: "  " }],
    ["the development one", { NODE_ENV: "production", JWT_SECRET: "development-secret" }],
    ["the development one, on Render", { RENDER: "true", JWT_SECRET: " development-secret " }],
  ])("refuses to sign in production when JWT_SECRET is %s", (_name, vars) => {
    env(vars);
    expect(() => signToken("u1")).toThrow(/JWT_SECRET/);
  });

  it("uses the real key in production", () => {
    env({ NODE_ENV: "production", RENDER: "true", JWT_SECRET: "a-real-key" });
    const token = signToken("u1");
    expect((jwt.verify(token, "a-real-key") as { userId: string }).userId).toBe("u1");
    expect(verifyToken(token)?.userId).toBe("u1");
    expect(verifyToken(jwt.sign({ userId: "u1" }, "development-secret"))).toBeNull();
  });

  it("still works without a key in development and tests", () => {
    for (const NODE_ENV of ["", "development", "test"]) {
      env({ NODE_ENV });
      expect(verifyToken(signToken("u1"))?.userId).toBe("u1");
    }
  });
});
