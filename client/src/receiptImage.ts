import { blobToDataUrl } from "./api";

/**
 * Receipt photos are shrunk in the browser before upload: at most 1280px on the long side and about 200 KB, as WebP
 * where the browser can encode it (Chrome, Android) and JPEG otherwise (iPhone Safari). The server caps uploads at
 * 400 KB and checks the bytes itself (server/src/lib/receipts.ts).
 */
export const MAX_SIDE = 1280;
export const TARGET_BYTES = 200 * 1024;
const SERVER_MAX = 400 * 1024;
const QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];

/** Fits w×h inside `max` on its long side, never enlarging. */
export const fitWithin = (w: number, h: number, max = MAX_SIDE) => {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
};

async function decode(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  // createImageBitmap applies the camera's EXIF rotation; an <img> from a data: URL is the fallback (the CSP allows
  // data: images, not blob: ones).
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    const img = new Image();
    img.src = await blobToDataUrl(file);
    await img.decode().catch(() => { throw new Error("That photo couldn't be opened. Try a JPEG or PNG."); });
    return Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight });
  }
}
const encode = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>(r => c.toBlob(r, type, q));

export async function compressReceipt(file: File): Promise<Blob> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Choose a photo (JPEG, PNG or WebP).");
  const src = await decode(file);
  let best: Blob | undefined;
  for (let side = MAX_SIDE; side >= 640; side = Math.round(side * 0.8)) {
    const { width, height } = fitWithin(src.width, src.height, side);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // transparent PNGs become white, not black, as JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(src, 0, 0, width, height);
    for (const type of ["image/webp", "image/jpeg"]) {
      for (const q of QUALITIES) {
        const b = await encode(canvas, type, q);
        if (!b || b.type !== type) break; // this browser can't encode it (Safari and WebP): try the next type
        if (!best || b.size < best.size) best = b;
        if (b.size <= TARGET_BYTES) return b;
      }
    }
  }
  if (best && best.size <= SERVER_MAX) return best;
  throw new Error("That photo is too detailed to shrink enough. Try a closer, simpler shot.");
}
