"use client";

import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { protectArtwork } from "@/app/admin/actions";
import { BUCKET_ORIGINALS } from "@/lib/config";
import { publicImageUrl } from "@/lib/images";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Artwork } from "@/lib/types";
import { decode, extensionFor, protectedCopies, stamp, uploadPublic, withTimeout } from "@/lib/upload";
import { Notice } from "./ui";

type Pending = Pick<Artwork, "id" | "title" | "image_path" | "original_path">;

/** Opens the best copy to work from: the private original, or else the current web copy. */
async function sourceFor(art: Pending): Promise<ImageBitmap> {
  if (art.original_path) {
    const { data } = await getBrowserClient().storage.from(BUCKET_ORIGINALS).download(art.original_path);
    // Some originals (HEIC from iPhones) can't be read by every browser; fall back to the web copy.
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

/**
 * Paintings hung before watermarks existed still have a full-size clean copy on the public site.
 * This makes their protected copies in the browser, one painting at a time, and swaps them in.
 */
export function WatermarkExisting({ works }: { works: Pending[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [done, setDone] = useState(0);

  if (!works.length && !done) return null;

  async function run() {
    setBusy(true);
    setFailures([]);
    let ok = 0;
    const failed: string[] = [];
    for (const [i, art] of works.entries()) {
      setProgress(`Adding the watermark to "${art.title}" (${i + 1} of ${works.length})…`);
      try {
        const bitmap = await withTimeout(sourceFor(art), 120_000, "Downloading the painting");
        let copies: { gallery: Blob; closeup: Blob };
        try {
          copies = await withTimeout(protectedCopies(bitmap), 90_000, "Preparing the copies");
        } finally {
          bitmap.close();
        }
        const s = stamp();
        const galleryPath = await withTimeout(uploadPublic(`${art.id}/${s}-gallery.${extensionFor(copies.gallery.type)}`, copies.gallery), 120_000, "Uploading the gallery copy");
        const closeupPath = await withTimeout(uploadPublic(`${art.id}/${s}-closeup.${extensionFor(copies.closeup.type)}`, copies.closeup), 120_000, "Uploading the close-up");
        const res = await protectArtwork(art.id, { image_path: galleryPath, closeup_path: closeupPath });
        if (!res.ok) throw new Error(res.error);
        ok++;
        setDone((n) => n + 1);
      } catch (e) {
        failed.push(`${art.title}: ${e instanceof Error ? e.message : String(e)}`);
        // A missing database column affects every painting, so stop at the first one.
        if (e instanceof Error && e.message.includes("watermarks.sql")) break;
      }
    }
    setFailures(failed);
    setProgress(ok ? `Done: ${ok} ${ok === 1 ? "painting is" : "paintings are"} now watermarked when clicked.` : null);
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="admin-panel mb-10" aria-live="polite">
      <div className="flex flex-wrap items-start gap-4">
        <ShieldCheck size={26} strokeWidth={1.3} className="mt-1 shrink-0 text-walnut" aria-hidden />
        <div className="min-w-[16rem] flex-1">
          <h2 className="admin-panel-title mb-2">Watermark your paintings</h2>
          {works.length ? (
            <p className="text-[1.02rem] leading-relaxed text-ink">
              {works.length} {works.length === 1 ? "painting was" : "paintings were"} hung before watermarks. Visitors can still open a full-size copy
              without the &ldquo;HH Fine Art&rdquo; mark. Add the watermark to {works.length === 1 ? "it" : "them"} now: the walls look the same, the
              close-up gets the mark, and the full-size clean copy is removed. Keep this page open until it finishes.
            </p>
          ) : (
            <p className="text-[1.02rem] leading-relaxed text-ink">Every painting is watermarked when clicked.</p>
          )}
          {progress ? <p className="mt-3 text-[1rem] text-umber">{progress}</p> : null}
          {failures.length ? (
            <div className="mt-3">
              <Notice tone="error">
                {failures.length === 1 ? "One painting couldn't be watermarked" : `${failures.length} paintings couldn't be watermarked`}:{" "}
                {failures.join(" · ")}
              </Notice>
            </div>
          ) : null}
        </div>
        {works.length ? (
          <button type="button" className="admin-button admin-button-primary" onClick={run} disabled={busy}>
            {busy ? "Working…" : `Add watermarks (${works.length})`}
          </button>
        ) : null}
      </div>
    </section>
  );
}
