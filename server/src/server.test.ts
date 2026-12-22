import { describe, it, expect, vi } from "vitest";

const order: string[] = [];
let finishCleanup!: () => void;
vi.mock("./app.js", () => ({ app: { listen: vi.fn() } }));
vi.mock("./lib/prisma.js", () => ({ prisma: {} }));
vi.mock("./lib/demoWorkspace.js", () => ({
  cleanupExpiredDemos: () => new Promise(resolve => { order.push("cleanup started"); finishCleanup = () => { order.push("cleanup finished"); resolve({ workspaces: 0, users: 0 }); }; }),
}));
vi.mock("./lib/recurring.js", () => ({ materialiseDue: async () => { order.push("bills"); return 0; } }));

describe("hourly job", () => {
  it("creates recurring bills only after the demo cleanup has finished", async () => {
    await import("./server.js");
    expect(order).toEqual(["cleanup started"]);
    finishCleanup();
    await vi.waitFor(() => expect(order).toEqual(["cleanup started", "cleanup finished", "bills"]));
  });
});
