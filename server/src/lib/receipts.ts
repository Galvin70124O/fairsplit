/**
 * Receipt photos. The browser resizes them to <= 1280px and ~200 KB (JPEG or WebP) before uploading; the server
 * still caps the size and decides the type from the file's own bytes, never from its name or Content-Type.
 */
export const RECEIPT_MAX_BYTES = 400 * 1024;

const starts = (b: Buffer, bytes: number[], at = 0) => b.length >= at + bytes.length && bytes.every((x, i) => b[at + i] === x);
const ascii = (s: string) => [...s].map(c => c.charCodeAt(0));

/** The image type from its magic bytes, or null for anything else (PDF, HTML, SVG, GIF, text…). */
export function sniffImage(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (starts(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(b, ascii("RIFF")) && starts(b, ascii("WEBP"), 8)) return "image/webp";
  return null;
}
