"use client";

import { ImageUp, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { type ArtworkInput, deleteArtwork, discardUploads, protectArtwork, removeWatermark, saveArtwork } from "@/app/admin/actions";
import { PaintingSlot } from "@/components/site/PaintingSlot";
import { resolveFrame } from "@/lib/images";
import type { Artwork, ArtworkPicture, FrameStyle } from "@/lib/types";
import {
  ACCEPTED_TYPES,
  extensionFor,
  makeDerivatives,
  cleanFullCopy,
  openPaintingSource,
  protectedCopies,
  readDimensions,
  stamp,
  uploadOriginal,
  uploadPublic,
  validateImage,
  withTimeout,
} from "@/lib/upload";
import { PictureSlots, type SlotPicture, storedPicture } from "./PictureSlots";
import { Button, Field, Notice, Select, TextArea, TextInput, Toggle } from "./ui";

const MEDIA = [
  "Oil on canvas",
  "Oil on linen",
  "Oil on panel",
  "Oil on board",
  "Acrylic on canvas",
  "Acrylic on paper",
  "Watercolour on paper",
  "Gouache on paper",
  "Pastel on paper",
  "Charcoal on paper",
  "Graphite on paper",
  "Pencil on paper",
  "Ink on paper",
  "Mixed media",
];

const FRAME_OPTIONS: { value: FrameStyle; label: string; note: string }[] = [
  { value: "walnut", label: "Dark walnut", note: "Deep wood with a thin gold edge" },
  { value: "gilt", label: "Aged gilt", note: "Dark, tarnished gold moulding" },
  { value: "paper", label: "Black with mount", note: "Black frame, ivory mount: suits drawings" },
  { value: "victorian-gilt", label: "Victorian gilt", note: "Wide 19th-century gold frame: acanthus, egg-and-dart, big carved corners" },
  { value: "fluted-gilt", label: "Fluted gilt", note: "19th-century gold with a wide fluted hollow and laurel edge" },
  { value: "barbizon-gilt", label: "Barbizon gilt", note: "Old, deep gold with a smooth hollow and shell corners" },
  { value: "carved-gold", label: "Carved gold", note: "Gilded acanthus leaves and pearls, like a Louis XIV frame" },
  { value: "black-gold", label: "Black and gold", note: "Dutch ebony ripples with a gilt egg-and-dart edge" },
  { value: "old-silver", label: "Old silver", note: "Tarnished silver leaf with carved leaves" },
  { value: "venetian-red", label: "Venetian red", note: "Deep red lacquer with worn gilt carving" },
  { value: "florentine-green", label: "Florentine green", note: "Dark green with gilt rosettes, Renaissance style" },
  { value: "carved-oak", label: "Carved oak", note: "Dark carved wood with beading, no gold" },
  { value: "none", label: "No frame", note: "Just the canvas" },
];

interface Picked {
  file: File;
  url: string;
  width: number;
  height: number;
}

type Phase =
  | { step: "idle" }
  | { step: "working"; message: string; progress?: number }
  | { step: "error"; message: string }
  | { step: "saved"; message: string; slug?: string };

export function ArtworkEditor({ artwork, currentYear }: { artwork: Artwork | null; currentYear: number }) {
  const router = useRouter();
  const isNew = !artwork;
  // A new painting's id is created when it is first saved, so its files share one folder.
  const idRef = useRef<string | null>(artwork?.id ?? null);
  const thisYear = currentYear;

  const [title, setTitle] = useState(artwork?.title ?? "");
  const [year, setYear] = useState<string>(artwork?.year ? String(artwork.year) : isNew ? String(thisYear) : "");
  const [medium, setMedium] = useState(artwork?.medium ?? "");
  const [dimensions, setDimensions] = useState(artwork?.dimensions ?? "");
  const [description, setDescription] = useState(artwork?.description ?? "");
  const [altText, setAltText] = useState(artwork?.alt_text ?? "");
  const [frame, setFrame] = useState<FrameStyle>(
    artwork ? (artwork.frame_style === "auto" ? resolveFrame(artwork) : artwork.frame_style) : "walnut",
  );
  const featured = artwork?.is_featured ?? false;
  const [published, setPublished] = useState(artwork?.is_published ?? true);
  const [forSale, setForSale] = useState(artwork?.print_available ?? false);
  // New paintings are watermarked unless you switch it off; existing ones keep what they have.
  const [watermark, setWatermark] = useState(artwork ? Boolean(artwork.closeup_path) : true);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [extras, setExtras] = useState<SlotPicture[]>(() => (artwork?.extra_images ?? []).map(storedPicture));
  const [hover, setHover] = useState<SlotPicture | null>(() => (artwork?.hover_image ? storedPicture(artwork.hover_image) : null));
  const [fileError, setFileError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [dragOver, setDragOver] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = phase.step === "working";

  useEffect(() => () => {
    if (picked) URL.revokeObjectURL(picked.url);
  }, [picked]);

  // Let go of preview images that are no longer in the frame, and all of them on leaving.
  const previewUrls = useRef(new Set<string>());
  useEffect(() => {
    const inUse = new Set([...extras, hover].flatMap((p) => (p?.url ? [p.url] : [])));
    for (const url of previewUrls.current) if (!inUse.has(url)) URL.revokeObjectURL(url);
    previewUrls.current = inUse;
  }, [extras, hover]);
  useEffect(() => () => previewUrls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  // Warn before leaving with unsaved work.
  const pictureIds = (list: { id: string }[] | undefined, over: { id: string } | null | undefined) =>
    [...(list ?? []).map((p) => p.id), "hover", over?.id ?? ""].join();
  const dirty =
    Boolean(picked) ||
    pictureIds(extras, hover) !== pictureIds(artwork?.extra_images, artwork?.hover_image) ||
    (artwork
      ? title !== artwork.title || description !== (artwork.description ?? "") || watermark !== Boolean(artwork.closeup_path)
      : title.length > 0);
  useEffect(() => {
    if (!dirty || busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);

  async function choose(file: File | undefined) {
    if (!file) return;
    const problem = validateImage(file);
    if (problem) return setFileError(problem);
    setFileError(null);
    setPhase((p) => (p.step === "saved" || p.step === "error" ? { step: "idle" } : p));
    try {
      const { width, height } = await readDimensions(file);
      setPicked({ file, url: URL.createObjectURL(file), width, height });
      if (!title) {
        const stem = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
        if (stem && !/^(img|dsc|pxl|photo|image)\s?\d/i.test(stem)) setTitle(stem.charAt(0).toUpperCase() + stem.slice(1));
      }
    } catch (e) {
      setFileError(e instanceof Error ? e.message : "That image couldn't be read.");
    }
  }

  // The artwork as it would appear, for the live preview.
  const previewArt: Artwork = {
    ...(artwork ?? ({} as Artwork)),
    id: artwork?.id ?? "new",
    slug: artwork?.slug ?? "preview",
    title: title || "Untitled",
    year: year ? Number(year) : null,
    medium: medium || null,
    dimensions: dimensions || null,
    description: description || null,
    alt_text: altText || null,
    frame_style: frame,
    is_featured: featured,
    is_published: published,
    width: picked?.width ?? artwork?.width ?? 4,
    height: picked?.height ?? artwork?.height ?? 5,
    image_path: artwork?.image_path ?? "",
    placeholder: !picked && !artwork,
    blur_data_url: null,
    dominant_color: null,
    extra_images: extras.map(previewPicture),
    hover_image: hover ? previewPicture(hover) : null,
    thumbnail_path: artwork?.thumbnail_path ?? null,
    original_path: artwork?.original_path ?? null,
    display_order: 0,
    created_at: "",
    updated_at: "",
  };

  // Photographs chosen but not uploaded yet are previewed straight from this device.
  const overrides: Record<string, string> = {};
  if (picked) overrides[previewArt.id] = picked.url;
  for (const p of [...extras, hover]) if (p?.url) overrides[`${previewArt.id}:${p.id}`] = p.url;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTitleError(null);
    if (isNew && !picked) {
      setFileError("Add a photograph of the painting.");
      return;
    }

    const uploaded = { public: [] as string[], originals: [] as string[] };
    idRef.current ??= crypto.randomUUID();
    const id = idRef.current;
    try {
      let image: ArtworkInput["image"];
      if (picked) {
        const steps = ["Step 1 of 4: preparing the web copies…", "Step 2 of 4: uploading the original photograph", "Step 3 of 4: uploading the gallery copies…"] as const;
        image = await uploadPicture(id, picked.file, watermark, uploaded, steps, (message) => setPhase({ step: "working", message }));
      }

      // The other pictures in the frame, one at a time so a phone never holds two large photographs.
      const waiting = [...extras, ...(hover ? [hover] : [])].filter((p) => p.file || (p.stored && watermark !== Boolean(p.stored.closeup_path)));
      const ready = new Map<string, ArtworkPicture>();
      for (const [n, p] of waiting.entries()) {
        const which = `Extra picture ${n + 1} of ${waiting.length}`;
        const say = (message: string) => setPhase({ step: "working", message });
        if (p.file) {
          const steps = [`${which}: preparing the web copies…`, `${which}: uploading the original photograph`, `${which}: uploading the gallery copies…`] as const;
          ready.set(p.id, { id: p.id, ...(await uploadPicture(id, p.file, watermark, uploaded, steps, say)) });
        } else if (p.stored) {
          say(`${which}: ${watermark ? "adding" : "removing"} the watermark…`);
          ready.set(p.id, { ...p.stored, ...(await remakeCopies(id, p.stored, title, watermark, uploaded)) });
        }
      }
      const finished = (p: SlotPicture) => ready.get(p.id) ?? p.stored!;
      const extraImages = extras.map(finished);
      const hoverImage = hover ? finished(hover) : null;

      // Watermark switched on or off for a painting that keeps its current photograph.
      if (artwork && !picked && watermark !== Boolean(artwork.closeup_path)) {
        setPhase({ step: "working", message: watermark ? "Adding the watermark…" : "Removing the watermark…" });
        const main = { public: [] as string[], originals: [] as string[] };
        try {
          const copies = await remakeCopies(id, artwork, artwork.title, watermark, main);
          const res = copies.closeup_path
            ? await protectArtwork(id, { image_path: copies.image_path, closeup_path: copies.closeup_path })
            : await removeWatermark(id, main.public.length ? { image_path: copies.image_path } : undefined);
          if (!res.ok) throw new Error(res.error);
        } catch (err) {
          if (main.public.length) void discardUploads(main);
          throw err;
        }
      }

      setPhase({ step: "working", message: isNew ? "Step 4 of 4: hanging the painting…" : "Saving changes…" });
      const res = await withTimeout(saveArtwork({
        id,
        isNew,
        // A name is optional: unnamed paintings are called "Untitled" (only you see it).
        title: title.trim() || "Untitled",
        description,
        year: year ? Number(year) : null,
        medium,
        dimensions: dimensions.replace(/\s*[xX]\s*/g, " × "),
        alt_text: altText,
        frame_style: frame,
        is_featured: featured,
        is_published: published,
        print_available: forSale,
        image,
        extra_images: extraImages,
        hover_image: hoverImage,
      }), 60_000, "Saving the painting");
      if (!res.ok) throw new Error(res.error);

      if (isNew) {
        // Ready for the next painting straight away: clear the form, keep the chosen frame.
        const name = title.trim() || "Untitled";
        if (picked) URL.revokeObjectURL(picked.url);
        setPicked(null);
        setTitle("");
        setYear(String(thisYear));
        setMedium("");
        setDimensions("");
        setDescription("");
        setAltText("");
        setPublished(true);
        setForSale(false);
        setWatermark(true);
        setExtras([]);
        setHover(null);
        idRef.current = null;
        setPhase({ step: "saved", message: `“${name}” is now on the wall.`, slug: res.data?.slug });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        setPicked(null);
        setExtras(extraImages.map(storedPicture));
        setHover(hoverImage ? storedPicture(hoverImage) : null);
        setPhase({ step: "saved", message: "Changes saved.", slug: res.data?.slug });
        router.refresh();
      }
    } catch (err) {
      if (uploaded.public.length || uploaded.originals.length) void discardUploads(uploaded);
      setPhase({ step: "error", message: err instanceof Error ? err.message : "Something went wrong while saving." });
    }
  }

  async function remove() {
    if (!artwork) return;
    setPhase({ step: "working", message: "Taking the painting down…" });
    const res = await deleteArtwork(artwork.id);
    if (!res.ok) return setPhase({ step: "error", message: res.error });
    router.push("/admin");
  }

  const years = Array.from({ length: thisYear - 1949 }, (_, i) => thisYear - i);
  if (year && !years.includes(Number(year))) years.push(Number(year));

  return (
    <form onSubmit={save} className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-16" noValidate>
      <div className="space-y-8">
        {phase.step === "saved" && isNew ? <SavedNotice message={phase.message} slug={phase.slug} next /> : null}
        {/* Image */}
        <div>
          <p className="admin-label">Photograph of the painting</p>
          <div
            className="admin-dropzone"
            data-over={dragOver || undefined}
            data-filled={Boolean(picked || artwork) || undefined}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void choose(e.dataTransfer.files?.[0]);
            }}
          >
            <ImageUp size={26} strokeWidth={1.2} className="text-gold" aria-hidden />
            {picked ? (
              <p className="text-ink">
                <span className="font-display text-[1.2rem] italic">{picked.file.name}</span>
                <span className="block text-[0.95rem] text-umber">
                  {picked.width} × {picked.height} px, {(picked.file.size / 1048576).toFixed(1)} MB. The original is kept untouched.
                </span>
              </p>
            ) : artwork ? (
              <p className="text-umber">Drop a new photograph here to replace the current image.</p>
            ) : (
              <p className="text-umber">
                <span className="block font-display text-[1.3rem] italic text-ink">Drop a photograph here</span>
                High-resolution JPEG, PNG or WebP, up to 50 MB.
              </p>
            )}
            <Button type="button" variant="secondary" onClick={() => inputRef.current?.click()} disabled={busy}>
              {picked || artwork ? "Choose a different file" : "Choose a file"}
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              className="sr-only"
              onChange={(e) => {
                void choose(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>
          {fileError ? (
            <p className="admin-error mt-2" role="alert">
              {fileError}
            </p>
          ) : null}
        </div>

        <PictureSlots extras={extras} hover={hover} onExtras={setExtras} onHover={setHover} disabled={busy} />

        <fieldset>
          <legend className="admin-label">Choose a frame</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {FRAME_OPTIONS.map((f) => (
              <label key={f.value} className="admin-choice" data-checked={frame === f.value || undefined}>
                <input type="radio" name="frame" value={f.value} checked={frame === f.value} onChange={() => setFrame(f.value)} className="sr-only" />
                <span className={`admin-swatch admin-swatch-${f.value}`} aria-hidden />
                <span>
                  <span className="block text-[1.02rem] text-ink">{f.label}</span>
                  <span className="block text-[0.88rem] leading-snug text-umber">{f.note}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <Field label="Name" htmlFor="title" error={titleError} optional hint="Written in gold handwriting under the painting in the gallery, and used in its web address.">
          <TextInput id="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
        </Field>

        <div className="space-y-5 border-t border-gold/25 pt-7">
          <Toggle checked={published} onChange={setPublished} label="On view" description="Turn off to hide the painting from visitors without deleting it." />
          <Toggle
            checked={forSale}
            onChange={setForSale}
            label="Sell prints"
            description="List it on the Purchase page in all three print sizes. Only for paintings whose design is your own."
          />
          <Toggle
            checked={watermark}
            onChange={setWatermark}
            label="Watermark"
            description="When a visitor clicks the painting, it shows “HH Fine Art” across it. The gallery wall always shows it clean."
          />
        </div>

        <details className="admin-more">
          <summary>More details for your records (optional, never shown on the site)</summary>
          <div className="mt-6 space-y-7">
            <div className="grid gap-8 sm:grid-cols-2">
              <Field label="Year" htmlFor="year">
                <Select id="year" value={year} onChange={(e) => setYear(e.target.value)}>
                  <option value="">Not dated</option>
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Dimensions" htmlFor="dimensions" hint="For example 60 × 80 cm">
                <TextInput
                  id="dimensions"
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  onBlur={() => setDimensions((d) => d.replace(/\s*[xX]\s*/g, " × "))}
                  maxLength={120}
                />
              </Field>
            </div>
            <Field label="Medium" htmlFor="medium">
              <TextInput id="medium" list="media" value={medium} onChange={(e) => setMedium(e.target.value)} maxLength={200} />
              <datalist id="media">
                {MEDIA.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Field>
            <Field label="Notes" htmlFor="description">
              <TextArea id="description" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} />
            </Field>
            <Field label="Description for screen readers" htmlFor="alt" hint="One sentence on what the painting shows, read aloud to visitors who can't see it.">
              <TextInput id="alt" value={altText} onChange={(e) => setAltText(e.target.value)} maxLength={500} />
            </Field>
          </div>
        </details>

        {phase.step === "working" ? (
          <div className="admin-progress" role="status">
            <p>
              {phase.message} <Elapsed key={phase.message} />
            </p>
            {typeof phase.progress === "number" ? (
              <div className="admin-progress-bar">
                <span style={{ width: `${Math.round(phase.progress * 100)}%` }} />
              </div>
            ) : null}
          </div>
        ) : null}
        {phase.step === "error" ? <Notice tone="error">{phase.message}</Notice> : null}
        {phase.step === "saved" && !isNew ? <SavedNotice message={phase.message} slug={phase.slug} /> : null}

        <div className="flex flex-wrap items-center gap-4 border-t border-gold/25 pt-7">
          <Button type="submit" busy={busy}>
            {isNew ? "Hang the painting" : "Save changes"}
          </Button>
          <Link href="/admin" className="admin-link">
            Cancel
          </Link>
          {artwork && !confirmDelete ? (
            <button type="button" className="admin-link ml-auto inline-flex items-center gap-1.5 text-burgundy" onClick={() => setConfirmDelete(true)} disabled={busy}>
              <Trash2 size={15} strokeWidth={1.5} aria-hidden /> Delete painting
            </button>
          ) : null}
        </div>
        {artwork && confirmDelete ? (
          <div className="admin-confirm" role="alertdialog" aria-labelledby="confirm-title">
            <p id="confirm-title" className="text-ink">
              Delete <em>{artwork.title}</em> permanently? Its record, web copies and stored original will be removed. This can&rsquo;t be undone.
            </p>
            <div className="mt-4 flex gap-3">
              <Button type="button" variant="danger" onClick={remove} busy={busy}>
                Delete permanently
              </Button>
              <Button type="button" variant="quiet" onClick={() => setConfirmDelete(false)} disabled={busy}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Live preview */}
      <aside className="lg:sticky lg:top-36 lg:self-start" aria-label="Preview">
        <p className="admin-label">How it will hang</p>
        <div className="admin-preview admin-preview-dark">
          <div className="mx-auto w-[72%]">
            <PaintingSlot art={previewArt} sizes="40vw" maxWidth="100%" maxHeight="44svh" overrides={overrides}>
              {title.trim() ? <p className="painting-name">{title.trim()}</p> : null}
            </PaintingSlot>
          </div>
          {!published ? <p className="mt-6 text-center text-[0.92rem] italic text-wall-muted">Hidden from visitors</p> : null}
        </div>
      </aside>
    </form>
  );
}

type Uploaded = { public: string[]; originals: string[] };

/** A picture as the live preview needs it, whether or not it has been uploaded. */
function previewPicture(p: SlotPicture): ArtworkPicture {
  return (
    p.stored ?? {
      id: p.id,
      image_path: "",
      closeup_path: null,
      thumbnail_path: "",
      original_path: null,
      width: p.width,
      height: p.height,
      blur_data_url: null,
      dominant_color: null,
    }
  );
}

/**
 * Makes a photograph's web copies and uploads them with the original. Every stored file is added
 * to `uploaded` as it goes, so a failed save can clean up after itself.
 */
async function uploadPicture(
  id: string,
  file: File,
  watermark: boolean,
  uploaded: Uploaded,
  steps: readonly [string, string, string],
  say: (message: string) => void,
): Promise<Omit<ArtworkPicture, "id">> {
  say(steps[0]);
  const d = await withTimeout(makeDerivatives(file, { watermark }), 90_000, "Preparing the web copies");
  const s = stamp();

  say(`${steps[1]} (${(file.size / 1048576).toFixed(1)} MB)…`);
  // Generous limit: 45 s plus time for a slow (~200 KB/s) connection.
  const original_path = await withTimeout(
    uploadOriginal(id, file),
    45_000 + (file.size / 200_000) * 1000,
    "Uploading the original photograph",
  );
  uploaded.originals.push(original_path);

  say(steps[2]);
  const put = async (name: string, blob: Blob, ms: number, what: string) => {
    const path = await withTimeout(uploadPublic(`${id}/${s}-${name}.${extensionFor(blob.type)}`, blob), ms, what);
    uploaded.public.push(path);
    return path;
  };
  const image_path = await put("gallery", d.gallery, 120_000, "Uploading the gallery copy");
  const closeup_path = d.closeup ? await put("closeup", d.closeup, 120_000, "Uploading the watermarked close-up") : null;
  const thumbnail_path = await put("thumb", d.thumb, 60_000, "Uploading the thumbnail");

  return {
    image_path,
    closeup_path,
    thumbnail_path,
    original_path,
    width: d.width,
    height: d.height,
    blur_data_url: d.blurDataUrl,
    dominant_color: d.dominantColor,
  };
}

/**
 * New web copies of a stored picture, with or without the watermark. Without it, the close-up gets
 * its full detail back from the private original; if there is none, the gallery copy is kept.
 */
async function remakeCopies(
  id: string,
  source: { image_path: string; original_path: string | null },
  title: string,
  watermark: boolean,
  uploaded: Uploaded,
): Promise<{ image_path: string; closeup_path: string | null }> {
  if (!watermark && !source.original_path) return { image_path: source.image_path, closeup_path: null };
  const bitmap = await withTimeout(openPaintingSource({ ...source, title }), 120_000, "Downloading the painting");
  let gallery: Blob;
  let closeup: Blob | null = null;
  try {
    if (watermark) ({ gallery, closeup } = await withTimeout(protectedCopies(bitmap), 90_000, "Adding the watermark"));
    else gallery = await withTimeout(cleanFullCopy(bitmap), 90_000, "Preparing the copy");
  } finally {
    bitmap.close();
  }
  const s = stamp();
  const image_path = await withTimeout(
    uploadPublic(`${id}/${s}-${watermark ? "gallery" : "display"}.${extensionFor(gallery.type)}`, gallery),
    120_000,
    "Uploading the gallery copy",
  );
  uploaded.public.push(image_path);
  if (!closeup) return { image_path, closeup_path: null };
  const closeup_path = await withTimeout(
    uploadPublic(`${id}/${s}-closeup.${extensionFor(closeup.type)}`, closeup),
    120_000,
    "Uploading the watermarked close-up",
  );
  uploaded.public.push(closeup_path);
  return { image_path, closeup_path };
}

/** Seconds spent on the current step, so a slow upload never looks frozen. */
function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return seconds >= 2 ? <span className="text-umber tabular-nums">({seconds}s)</span> : null;
}

/** Confirmation after saving, with the next steps one click away. */
function SavedNotice({ message, slug, next }: { message: string; slug?: string; next?: boolean }) {
  return (
    <div className="admin-notice admin-notice-success flex flex-wrap items-center gap-x-5 gap-y-2" role="status">
      <span>
        {message}
        {next ? " Drop in the next one below." : ""}
      </span>
      <span className="flex gap-4">
        {slug ? (
          <a href={`/works/${slug}`} target="_blank" rel="noreferrer" className="admin-link">
            See it on the site
          </a>
        ) : null}
        <Link href="/admin" className="admin-link">
          Back to the collection
        </Link>
      </span>
    </div>
  );
}
