import { randomInt } from "node:crypto";

const REF_LETTERS = "ACDEFGHJKMNPQRTUVWXY34679"; // no 0/O, 1/I/L, 2/Z, 5/S, 8/B

/** A commission reference number like HH-2612-K7QM. */
export function newCommissionRef() {
  const now = new Date();
  const yymm = `${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  let tail = "";
  for (let i = 0; i < 4; i++) tail += REF_LETTERS[randomInt(REF_LETTERS.length)];
  return `HH-${yymm}-${tail}`;
}

/** What kind of image the bytes really are (the browser's label can't be trusted). */
export function sniffImage(b: Buffer): { type: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: "image/png", ext: "png" };
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}
