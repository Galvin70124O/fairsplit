// Run by the server Vitest (server/vitest.config.ts). The canvas part needs a browser; this checks the sizing.
import { describe, expect, it } from "vitest";
import { fitWithin, MAX_SIDE, TARGET_BYTES } from "./receiptImage";

describe("receipt photo sizing", () => {
  it("fits the long side within 1280px, keeps the shape and never enlarges", () => {
    expect(MAX_SIDE).toBe(1280);
    expect(TARGET_BYTES).toBe(200 * 1024);
    expect(fitWithin(4032, 3024)).toEqual({ width: 1280, height: 960 }); // phone camera, landscape
    expect(fitWithin(3024, 4032)).toEqual({ width: 960, height: 1280 }); // portrait
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(20000, 10)).toEqual({ width: 1280, height: 1 });
    expect(fitWithin(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });
  });
});
