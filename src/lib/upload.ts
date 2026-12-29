"use client";

import { BUCKET_ORIGINALS, BUCKET_PUBLIC, DISPLAY_LONG_EDGE, GALLERY_LONG_EDGE, MAX_UPLOAD_BYTES, THUMB_LONG_EDGE } from "./config";
import { getBrowserClient } from "./supabase/client";
import { publicImageUrl } from "./images";
import { drawWatermark, loadWatermarkFonts } from "./watermark";

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/heif"];

export interface Derivatives {
  /**
   * Clean copy for the gallery walls. Watermarked paintings get a smaller one (GALLERY_LONG_EDGE);
   * without a watermark it is full size (DISPLAY_LONG_EDGE) and is also what the close-up shows.
   */
  gallery: Blob;
  /** Watermarked copy for the viewing room and close-up, or null when the painting isn't watermarked. */
  closeup: Blob | null;
  thumb: Blob;
  blurDataUrl: string;
  dominantColor: string;
  width: number;
  height: number;
}

/** Quick read of a file's pixel size, for the live preview. */
export async function readDimensions(file: File) {
  const bitmap = await decode(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

export function validateImage(file: File): string | null {
  if (!file.type.startsWith("image/")) return "That file isn't an image. Use a JPEG, PNG or WebP photograph of the painting.";
  if (file.type === "image/tiff") return "TIFF files can't be read by web browsers. Export the photograph as a high-quality JPEG or PNG first.";
  if (file.size > MAX_UPLOAD_BYTES) {
    return `That file is ${(file.size / 1048576).toFixed(0)} MB. The limit is ${MAX_UPLOAD_BYTES / 1048576} MB; export a JPEG at maximum quality instead.`;
  }
  return null;
}

export async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    // Respects the camera's EXIF orientation.
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser couldn't read that image. Try a JPEG or PNG export of the photograph.");
  }
}

/**
 * Makes the web copies of a painting in the browser, so large photographs never pass through
 * a server function. The original file itself is uploaded untouched.
 */
export async function makeDerivatives(file: File, { watermark }: { watermark: boolean }): Promise<Derivatives> {
  const bitmap = await decode(file);
  try {
    const { width, height } = bitmap;
    const { gallery, closeup } = watermark ? await protectedCopies(bitmap) : { gallery: await cleanFullCopy(bitmap), closeup: null };
    const thumb = await encode(resize(bitmap, THUMB_LONG_EDGE), 0.84);
    const tiny = resize(bitmap, 24);
    const blurDataUrl = tiny.toDataURL("image/jpeg", 0.6);
    const dominantColor = averageColour(tiny);
    return { gallery, closeup, thumb, blurDataUrl, dominantColor, width, height };
  } finally {
    bitmap.close();
  }
}

/** The clean gallery copy and the watermarked close-up copy of a painting. */
export async function protectedCopies(bitmap: ImageBitmap): Promise<{ gallery: Blob; closeup: Blob }> {
  const fonts = await loadWatermarkFonts();
  const gallery = await encode(resize(bitmap, GALLERY_LONG_EDGE), 0.9);
  const big = resize(bitmap, DISPLAY_LONG_EDGE);
  drawWatermark(big, fonts);
  const closeup = await encode(big, 0.88);
  return { gallery, closeup };
}

/** A full-size copy without a watermark, for paintings that aren't watermarked. */
export async function cleanFullCopy(bitmap: ImageBitmap): Promise<Blob> {
  return encode(resize(bitmap, DISPLAY_LONG_EDGE), 0.9);
}

/** Downscale in halving steps for a clean, sharp result (single large reductions alias badly). */
function resize(source: ImageBitmap, longEdge: number): HTMLCanvasElement {
  const scale = Math.min(1, longEdge / Math.max(source.width, source.height));
  const targetW = Math.max(1, Math.round(source.width * scale));
  const targetH = Math.max(1, Math.round(source.height * scale));

  let current: CanvasImageSource = source;
  let cw = source.width;
  let ch = source.height;
  while (cw / 2 >= targetW && ch / 2 >= targetH) {
    const step = document.createElement("canvas");
    step.width = Math.round(cw / 2);
    step.height = Math.round(ch / 2);
    const ctx = step.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(current, 0, 0, step.width, step.height);
    current = step;
    cw = step.width;
    ch = step.height;
  }
  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(current, 0, 0, targetW, targetH);
  return out;
}

/** WebP where the browser can encode it, high-quality JPEG otherwise (older Safari). */
function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp && webp.type === "image/webp") return resolve(webp);
        canvas.toBlob((jpeg) => (jpeg ? resolve(jpeg) : reject(new Error("Could not prepare the image."))), "image/jpeg", quality);
      },
      "image/webp",
      quality,
    );
  });
}

function averageColour(canvas: HTMLCanvasElement) {
  const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  let r = 0, g = 0, b = 0;
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    r += data[i]!;
    g += data[i + 1]!;
    b += data[i + 2]!;
  }
  const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function extensionFor(type: string) {
  return type === "image/webp" ? "webp" : type === "image/png" ? "png" : type === "image/avif" ? "avif" : "jpg";
}

function safeFileName(name: string) {
  const dot = name.lastIndexOf(".");
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "jpg";
  return `${stem || "painting"}.${ext || "jpg"}`;
}

/** Public web copy (display image, thumbnail or About photograph). Cached for a year: file names are unique. */
export async function uploadPublic(path: string, blob: Blob) {
  const { error } = await getBrowserClient()
    .storage.from(BUCKET_PUBLIC)
    .upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error(explainStorageError(error.message, "the web copy"));
  return path;
}

/** Guess a content type from the file name when the browser doesn't supply one. */
function contentTypeFor(file: File) {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase();
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "avif" ? "image/avif" : ext === "heic" ? "image/heic" : "image/jpeg";
}

/** The untouched original photograph, stored in the private originals bucket. */
export async function uploadOriginal(folder: string, file: File): Promise<string> {
  const path = `${folder}/${Date.now().toString(36)}-${safeFileName(file.name)}`;
  const { error } = await getBrowserClient()
    .storage.from(BUCKET_ORIGINALS)
    .upload(path, file, { contentType: contentTypeFor(file), cacheControl: "3600", upsert: false });
  if (error) throw new Error(explainStorageError(error.message, "the original photograph"));
  return path;
}

/** Turn Supabase Storage errors into something actionable. */
export function explainStorageError(message: string, what: string) {
  const m = message.toLowerCase();
  if (m.includes("row-level security") || m.includes("unauthorized") || m.includes("403"))
    return `Supabase refused to store ${what}: your account isn't set up as an admin. Run supabase/make-admin.sql again with your login email, then sign out and back in.`;
  if (m.includes("bucket not found"))
    return `Supabase couldn't find the storage bucket for ${what}. Run the migration file (supabase/migrations/…_gallery.sql) in the SQL Editor again.`;
  if (m.includes("maximum allowed size") || m.includes("too large") || m.includes("413"))
    return `${what.charAt(0).toUpperCase() + what.slice(1)} is too large for Supabase. Export the photo as a JPEG under 50 MB and try again.`;
  if (m.includes("mime type"))
    return `Supabase doesn't accept this file type for ${what}. Use a JPEG or PNG.`;
  return `Uploading ${what} failed: ${message}`;
}

/** Reject if a step takes longer than `ms`, so the page can never spin forever. */
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(
      () => reject(new Error(`${what} took too long (over ${Math.round(ms / 1000)} seconds). Check your internet connection and try again.`)),
      ms,
    );
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** A unique, cache-safe stamp for file names. */
export function stamp() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Resize an About-page photograph and upload it. */
export async function uploadAboutPhoto(file: File, longEdge = 2000) {
  const bitmap = await decode(file);
  try {
    const canvas = resize(bitmap, longEdge);
    const blob = await encode(canvas, 0.88);
    const path = `about/${stamp()}.${extensionFor(blob.type)}`;
    await uploadPublic(path, blob);
    return { path, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

/**
 * Shrinks a visitor's reference photo in their browser before it is sent with a commission
 * request: a sharp JPEG no larger than `maxBytes`, with the camera's rotation applied.
 */
export async function prepareReferencePhoto(file: File, longEdge: number, maxBytes: number): Promise<Blob> {
  const bitmap = await decode(file);
  try {
    for (const [edge, quality] of [[longEdge, 0.84], [longEdge, 0.72], [Math.round(longEdge * 0.75), 0.72], [Math.round(longEdge * 0.55), 0.7]] as const) {
      const canvas = resize(bitmap, edge);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= maxBytes) return blob;
    }
    throw new Error("That photo is too large to send. Please try a smaller one.");
  } finally {
    bitmap.close();
  }
}

/**
 * Opens the best copy of a painting that's already on the walls: the private original, or the
 * current web copy when the original is missing or the browser can't read it (HEIC from iPhones).
 */
export async function openPaintingSource(art: { title: string; image_path: string; original_path: string | null }): Promise<ImageBitmap> {
  if (art.original_path) {
    const { data } = await getBrowserClient().storage.from(BUCKET_ORIGINALS).download(art.original_path);
    if (data) {
      try {
        return await decode(data);
      } catch {
        /* use the web copy below */
      }
    }
  }
  const res = await fetch(publicImageUrl(art.image_path), { cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't download "${art.title}".`);
  return decode(await res.blob());
}
