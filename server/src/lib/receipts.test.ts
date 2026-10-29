import { describe, expect, it } from "vitest";
import { sniffImage } from "./receipts.js";

const bytes = (...parts: (number[] | string)[]) => Buffer.concat(parts.map(p => (typeof p === "string" ? Buffer.from(p, "latin1") : Buffer.from(p))));

describe("sniffImage", () => {
  it("recognises JPEG, PNG and WebP by their bytes", () => {
    expect(sniffImage(bytes([0xff, 0xd8, 0xff, 0xe0], "rest"))).toBe("image/jpeg");
    expect(sniffImage(bytes([0x89], "PNG", [0x0d, 0x0a, 0x1a, 0x0a], "rest"))).toBe("image/png");
    expect(sniffImage(bytes("RIFF", [1, 2, 3, 4], "WEBPVP8 "))).toBe("image/webp");
  });
  it("rejects everything else, whatever it's called", () => {
    for (const b of [bytes("%PDF-1.7"), bytes("<svg xmlns='http://www.w3.org/2000/svg'/>"), bytes("GIF89a"), bytes("<html>"), bytes("RIFF", [0, 0, 0, 0], "WAVE"), bytes([0xff, 0xd8]), Buffer.alloc(0)])
      expect(sniffImage(b)).toBeNull();
  });
});
