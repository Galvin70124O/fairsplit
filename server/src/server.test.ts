import { describe, it, expect, vi } from "vitest";

const order: string[] = [];
let finishCleanup!: () => void;
vi.mock("./app.js", () => ({ app: { listen: vi.fn() } }));
vi.mock("./lib/prisma.js", () => ({ prisma: {} }));
vi.mock("./lib/demoWorkspace.js", () => ({
  cleanupExpiredDemos: () => new Promise(resolve => { order.push("cleanup started"); finishCleanup = () => { order.push("cleanup finished"); resolve({ workspaces: 0, users: 0 }); }; }),
}));
vi.mock("./lib/recurring.js", () => ({ materialiseDue: async () => { order.push("bills"); return 0; } }));

describe("start-up", () => {
  it("refuses to start in production without a real JWT_SECRET", async () => {
    const { app } = await import("./app.js");
    for (const [name, value] of [["NODE_ENV", "production"], ["RENDER", "true"], ["JWT_SECRET", ""]]) vi.stubEnv(name, value);
    try {
      await expect(import("./server.js")).rejects.toThrow(/JWT_SECRET/);
      expect(app.listen).not.toHaveBeenCalled();
      expect(order).toEqual([]); // no cleanup or bills either
    } finally { vi.unstubAllEnvs(); vi.resetModules(); order.length = 0; }
  });
});

describe("hourly job", () => {
  it("creates recurring bills only after the demo cleanup has finished", async () => {
    await import("./server.js");
    expect(order).toEqual(["cleanup started"]);
    finishCleanup();
    await vi.waitFor(() => expect(order).toEqual(["cleanup started", "cleanup finished", "bills"]));
  });
});
