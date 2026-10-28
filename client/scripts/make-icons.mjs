// Draws the app icons (client/public/icons/*.png) from the split-circle logo: LogoMark in src/ui.tsx is two half
// discs in a 24-unit box, a solid left half centred at (11,12) and a 45% right half centred at (13,12), radius 10.
// No dependencies: 4x4 supersampling and a hand-written PNG encoder. Run: node client/scripts/make-icons.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");
const PAPER = [0xfa, 0xf7, 0xf2], TEAL = [0x0f, 0x76, 0x6e];

/** Colour [r,g,b,a 0-1] at logo coordinates (x,y) in the 24-unit box, over `bg` (or nothing). */
function logo(x, y) {
  const inLeft = x <= 11 && (x - 11) ** 2 + (y - 12) ** 2 <= 100;
  const inRight = x >= 13 && (x - 13) ** 2 + (y - 12) ** 2 <= 100;
  return inLeft ? 1 : inRight ? 0.45 : 0;
}

/**
 * size: pixels; scale: logo width as a share of the icon; shape: "rounded" (transparent corners) or "full" (full bleed,
 * for maskable and Apple icons, which the system crops itself).
 */
function draw(size, scale, shape) {
  const px = Buffer.alloc(size * size * 4);
  const unit = (size * scale) / 22; // the logo spans x 1..23 (22 units) and y 2..22
  const ox = (size - 22 * unit) / 2 - unit, oy = (size - 20 * unit) / 2 - 2 * unit;
  const r = size * 0.22, S = 4;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    let cover = 0, ink = 0;
    for (let sj = 0; sj < S; sj++) for (let si = 0; si < S; si++) {
      const x = i + (si + 0.5) / S, y = j + (sj + 0.5) / S;
      if (shape === "rounded") {
        const dx = Math.max(r - x, 0, x - (size - r)), dy = Math.max(r - y, 0, y - (size - r));
        if (dx * dx + dy * dy > r * r) continue;
      }
      cover++;
      ink += logo((x - ox) / unit, (y - oy) / unit);
    }
    const a = cover / (S * S), t = cover ? ink / cover : 0, k = (j * size + i) * 4;
    for (let c = 0; c < 3; c++) px[k + c] = Math.round(PAPER[c] + (TEAL[c] - PAPER[c]) * t);
    px[k + 3] = Math.round(a * 255);
  }
  return png(size, px);
}

function png(size, rgba) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]), sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

fs.mkdirSync(out, { recursive: true });
const icons = [
  ["icon-192.png", 192, 0.66, "rounded"],
  ["icon-512.png", 512, 0.66, "rounded"],
  ["icon-maskable-512.png", 512, 0.5, "full"], // inside the maskable safe zone (a circle of 80% of the width)
  ["apple-touch-icon.png", 180, 0.6, "full"],
];
for (const [name, size, scale, shape] of icons) {
  fs.writeFileSync(path.join(out, name), draw(size, scale, shape));
  console.log(`${name} ${size}x${size}`);
}
