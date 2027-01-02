"use server";

import { updateTag } from "next/cache";
import { BUCKET_ORIGINALS, BUCKET_PUBLIC } from "@/lib/config";
import { GALLERY_TAG } from "@/lib/data";
import { slugify } from "@/lib/format";
import { requireAdmin } from "@/lib/supabase/server";
import { MAX_EXTRA_PICTURES } from "@/lib/slot";
import type { AboutSectionKind, Artwork, ArtworkPicture, FrameStyle, SiteSettings } from "@/lib/types";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FRAMES: FrameStyle[] = [
  "auto",
  "gilt",
  "walnut",
  "paper",
  "none",
  "carved-gold",
  "black-gold",
  "old-silver",
  "venetian-red",
  "florentine-green",
  "carved-oak",
  "victorian-gilt",
  "fluted-gilt",
  "barbizon-gilt",
];

/** The prints column only exists once supabase/migrations/20261117000000_prints.sql has been run. */
function explainDbError(message: string, prefix: string) {
  if (message.includes("frame_style")) {
    return "The new frames aren't set up in the database yet. In Supabase, open the SQL Editor and run supabase/migrations/20261218000000_carved_frames.sql, then try again.";
  }
  if (message.includes("extra_images") || message.includes("hover_image")) {
    return "Extra pictures aren't set up in the database yet. In Supabase, open the SQL Editor and run supabase/migrations/20270102000000_picture_slots.sql, then try again.";
  }
  if (message.includes("closeup_path")) {
    return "Watermarks aren't set up in the database yet. In Supabase, open the SQL Editor and run supabase/migrations/20261229000000_watermarks.sql, then try again.";
  }
  if (message.includes("print_available")) {
    return "Prints aren't set up in the database yet. In Supabase, open the SQL Editor and run supabase/migrations/20261117000000_prints.sql, then try again.";
  }
  return `${prefix}: ${message}`;
}

/** Columns added by later migrations. */
const OPTIONAL_COLUMNS = ["print_available", "extra_images", "hover_image"];

/**
 * Writes a painting's row. Before a migration is run, saving still works for paintings that don't
 * use its column: a missing column with nothing to store in it is dropped and the write retried.
 */
async function writeRow(row: Record<string, unknown>, write: () => PromiseLike<{ error: { message: string } | null }>) {
  for (;;) {
    const { error } = await write();
    if (!error) return null;
    const missing = OPTIONAL_COLUMNS.find((c) => c in row && error.message.includes(c));
    const value = missing ? row[missing] : undefined;
    if (!missing || (Array.isArray(value) ? value.length : value)) return error;
    delete row[missing];
  }
}

function fail(error: unknown): { ok: false; error: string } {
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, error: message };
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t) return null;
  return t.slice(0, max);
}

/** Storage paths created by the dashboard are "<uuid>/<file>" or "about/<file>": nothing else is accepted. */
function safePath(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  return /^(?:[0-9a-f-]{36}|about)\/[A-Za-z0-9._-]{1,160}$/.test(v) ? v : null;
}

/** Checks one extra picture sent by the editor and keeps only the fields we store. */
function cleanPicture(id: string, p: ArtworkPicture): ArtworkPicture {
  const own = (v: unknown) => {
    const path = safePath(v);
    return path?.startsWith(`${id}/`) ? path : null;
  };
  const image_path = own(p?.image_path);
  const closeup_path = p?.closeup_path ? own(p.closeup_path) : null;
  const thumbnail_path = own(p?.thumbnail_path);
  const original_path = p?.original_path ? own(p.original_path) : null;
  if (!UUID.test(p?.id) || !image_path || !thumbnail_path || (p.closeup_path && !closeup_path) || (p.original_path && !original_path)) {
    throw new Error("One of the extra pictures is invalid. Remove it and add it again.");
  }
  if (!(p.width > 0 && p.height > 0)) throw new Error("Could not read the size of one of the extra pictures.");
  return {
    id: p.id,
    image_path,
    closeup_path,
    thumbnail_path,
    original_path,
    width: Math.round(p.width),
    height: Math.round(p.height),
    blur_data_url: typeof p.blur_data_url === "string" && p.blur_data_url.length < 6000 ? p.blur_data_url : null,
    dominant_color: typeof p.dominant_color === "string" && /^#[0-9a-f]{6}$/i.test(p.dominant_color) ? p.dominant_color : null,
  };
}

/** Every stored file belonging to a set of extra pictures. */
function pictureFiles(pictures: (ArtworkPicture | null | undefined)[]) {
  const list = pictures.filter((p): p is ArtworkPicture => !!p);
  return {
    public: list.flatMap((p) => [p.image_path, p.closeup_path, p.thumbnail_path]).filter((p): p is string => !!p),
    originals: list.flatMap((p) => (p.original_path ? [p.original_path] : [])),
  };
}

// ---------------------------------------------------------------------------------------------
//  Artworks
// ---------------------------------------------------------------------------------------------

export interface ArtworkInput {
  id: string;
  isNew: boolean;
  title: string;
  description: string;
  year: number | null;
  medium: string;
  dimensions: string;
  alt_text: string;
  frame_style: FrameStyle;
  is_featured: boolean;
  is_published: boolean;
  print_available: boolean;
  /** Present only when a new image was uploaded. */
  image?: {
    image_path: string;
    /** The watermarked copy, or null when the painting isn't watermarked. */
    closeup_path: string | null;
    thumbnail_path: string;
    original_path: string | null;
    width: number;
    height: number;
    blur_data_url: string | null;
    dominant_color: string | null;
  };
  /** The other pictures in the frame, in order, and the "show when hovered" one: always the full set. */
  extra_images: ArtworkPicture[];
  hover_image: ArtworkPicture | null;
}

export async function saveArtwork(input: ArtworkInput): Promise<ActionResult<{ id: string; slug: string }>> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(input.id)) throw new Error("That artwork reference isn't valid.");

    const title = text(input.title, 200);
    if (!title) throw new Error("Give the painting a name.");
    const year =
      input.year === null || input.year === undefined
        ? null
        : Number.isInteger(input.year) && input.year >= 1000 && input.year <= 2200
          ? input.year
          : null;
    const frame = FRAMES.includes(input.frame_style) ? input.frame_style : "auto";

    const row: Record<string, unknown> = {
      title,
      description: text(input.description, 5000),
      year,
      medium: text(input.medium, 200),
      dimensions: text(input.dimensions, 120),
      alt_text: text(input.alt_text, 500),
      frame_style: frame,
      is_featured: Boolean(input.is_featured),
      is_published: Boolean(input.is_published),
      print_available: Boolean(input.print_available),
    };

    if (!Array.isArray(input.extra_images) || input.extra_images.length > MAX_EXTRA_PICTURES) {
      throw new Error(`One frame holds up to ${MAX_EXTRA_PICTURES + 1} pictures.`);
    }
    const extraImages = input.extra_images.map((p) => cleanPicture(input.id, p));
    const hoverImage = input.hover_image ? cleanPicture(input.id, input.hover_image) : null;
    row.extra_images = extraImages;
    row.hover_image = hoverImage;

    let previous: Artwork | null = null;
    if (!input.isNew) {
      const { data } = await supabase
        .from("artworks")
        .select("*")
        .eq("id", input.id)
        .maybeSingle();
      if (!data) throw new Error("This painting no longer exists. It may have been deleted.");
      previous = data;
    }

    if (input.image) {
      const img = input.image;
      const image_path = safePath(img.image_path);
      const closeup_path = img.closeup_path ? safePath(img.closeup_path) : null;
      const thumbnail_path = safePath(img.thumbnail_path);
      const original_path = img.original_path ? safePath(img.original_path) : null;
      if (!image_path || !thumbnail_path || (img.closeup_path && !closeup_path) || (img.original_path && !original_path)) {
        throw new Error("The uploaded image paths are invalid.");
      }
      if (!(img.width > 0 && img.height > 0)) throw new Error("Could not read the image dimensions.");
      Object.assign(row, {
        image_path,
        closeup_path,
        thumbnail_path,
        original_path,
        width: Math.round(img.width),
        height: Math.round(img.height),
        blur_data_url: typeof img.blur_data_url === "string" && img.blur_data_url.length < 6000 ? img.blur_data_url : null,
        dominant_color: typeof img.dominant_color === "string" && /^#[0-9a-f]{6}$/i.test(img.dominant_color) ? img.dominant_color : null,
      });
    } else if (input.isNew) {
      throw new Error("Add an image of the painting before saving.");
    }

    // A readable, unique address: /works/still-life-with-quinces
    const base = slugify(title) || "untitled";
    let slug = previous && slugify(title) === previous.slug.replace(/-\d+$/, "") ? previous.slug : base;
    if (slug !== previous?.slug) {
      const { data: taken } = await supabase.from("artworks").select("slug, id").like("slug", `${base}%`);
      const used = new Set((taken ?? []).filter((t) => t.id !== input.id).map((t) => t.slug));
      let n = 2;
      while (used.has(slug)) slug = `${base}-${n++}`;
    }
    row.slug = slug;

    if (input.isNew) {
      // New works hang at the start of the walk; reorder them from the collection page.
      const { data: first } = await supabase.from("artworks").select("display_order").order("display_order").limit(1).maybeSingle();
      row.display_order = (first?.display_order ?? 1) - 1;
      const error = await writeRow(row, () => supabase.from("artworks").insert({ id: input.id, ...row }));
      if (error) throw new Error(explainDbError(error.message, "Could not save the painting"));
    } else {
      const error = await writeRow(row, () => supabase.from("artworks").update(row).eq("id", input.id));
      if (error) throw new Error(explainDbError(error.message, "Could not save the changes"));
      // Remove the files the new image replaced.
      if (input.image && previous) {
        await removeFiles(supabase, {
          public: [previous.image_path, previous.closeup_path, previous.thumbnail_path].filter(
            (p): p is string => !!p && p !== row.image_path && p !== row.closeup_path && p !== row.thumbnail_path,
          ),
          originals: previous.original_path && previous.original_path !== row.original_path ? [previous.original_path] : [],
        });
      }
      // And the files of extra pictures that were taken out or remade.
      if (previous) {
        const before = pictureFiles([...(previous.extra_images ?? []), previous.hover_image]);
        const now = pictureFiles([...extraImages, hoverImage]);
        await removeFiles(supabase, {
          public: before.public.filter((p) => !now.public.includes(p)),
          originals: before.originals.filter((p) => !now.originals.includes(p)),
        });
      }
    }

    updateTag(GALLERY_TAG);
    return { ok: true, data: { id: input.id, slug } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteArtwork(id: string): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(id)) throw new Error("That artwork reference isn't valid.");
    const { data: art } = await supabase
      .from("artworks")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    const { error } = await supabase.from("artworks").delete().eq("id", id);
    if (error) throw new Error(`Could not delete the painting: ${error.message}`);
    // Remove every file stored under this artwork's folder, in both buckets.
    await removeFolder(supabase, BUCKET_PUBLIC, id);
    await removeFolder(supabase, BUCKET_ORIGINALS, id);
    if (art) {
      await removeFiles(supabase, {
        public: [art.image_path, art.closeup_path, art.thumbnail_path].filter((p): p is string => !!p),
        originals: art.original_path ? [art.original_path] : [],
      });
    }
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Turns the watermark on for a painting already on the walls, using copies made in the browser: a
 * clean gallery copy and a watermarked close-up. The old full-size clean copy is then deleted, so
 * the only unmarked full-size image left is the private original.
 */
export async function protectArtwork(id: string, paths: { image_path: string; closeup_path: string }): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(id)) throw new Error("That artwork reference isn't valid.");
    const image_path = safePath(paths.image_path);
    const closeup_path = safePath(paths.closeup_path);
    if (!image_path?.startsWith(`${id}/`) || !closeup_path?.startsWith(`${id}/`)) throw new Error("The uploaded image paths are invalid.");

    const { data: previous } = await supabase.from("artworks").select("*").eq("id", id).maybeSingle();
    if (!previous) throw new Error("This painting no longer exists. It may have been deleted.");
    const { error } = await supabase.from("artworks").update({ image_path, closeup_path }).eq("id", id);
    if (error) throw new Error(explainDbError(error.message, "Could not save the watermarked copies"));

    await removeFiles(supabase, {
      public: [previous.image_path, previous.closeup_path].filter(
        (p): p is string => !!p && p !== image_path && p !== closeup_path && p !== previous.thumbnail_path && !p.startsWith("/"),
      ),
      originals: [],
    });
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Takes the watermark off a painting. With `image_path` (a full-size clean copy made in the
 * browser from the original) the walls and the close-up both show that; without it, the close-up
 * shows the existing gallery copy.
 */
export async function removeWatermark(id: string, paths?: { image_path: string }): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(id)) throw new Error("That artwork reference isn't valid.");
    const image_path = paths ? safePath(paths.image_path) : null;
    if (paths && !image_path?.startsWith(`${id}/`)) throw new Error("The uploaded image paths are invalid.");
    const { data: previous } = await supabase.from("artworks").select("*").eq("id", id).maybeSingle();
    if (!previous) throw new Error("This painting no longer exists. It may have been deleted.");
    if (!previous.closeup_path) return { ok: true };
    const { error } = await supabase
      .from("artworks")
      .update(image_path ? { closeup_path: null, image_path } : { closeup_path: null })
      .eq("id", id);
    if (error) throw new Error(explainDbError(error.message, "Could not remove the watermark"));
    const old = [previous.closeup_path, image_path ? previous.image_path : null].filter(
      (p): p is string => !!p && p !== image_path && p !== previous.thumbnail_path && !p.startsWith("/"),
    );
    if (old.length) await removeFiles(supabase, { public: old, originals: [] });
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Saves the hanging order. `ids` is the full list in its new order. */
export async function reorderArtworks(ids: string[]): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!Array.isArray(ids) || ids.length > 2000 || !ids.every((i) => UUID.test(i))) throw new Error("Invalid order.");
    const results = await Promise.all(
      ids.map((id, index) => supabase.from("artworks").update({ display_order: (index + 1) * 10 }).eq("id", id)),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(`Could not save the order: ${failed.error.message}`);
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setArtworkFlags(
  id: string,
  flags: { is_published?: boolean; is_featured?: boolean; print_available?: boolean },
): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(id)) throw new Error("That artwork reference isn't valid.");
    const patch: Record<string, boolean> = {};
    if (typeof flags.is_published === "boolean") patch.is_published = flags.is_published;
    if (typeof flags.is_featured === "boolean") patch.is_featured = flags.is_featured;
    if (typeof flags.print_available === "boolean") patch.print_available = flags.print_available;
    const { error } = await supabase.from("artworks").update(patch).eq("id", id);
    if (error) throw new Error(explainDbError(error.message, "Could not save"));
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------------------------
//  Site details
// ---------------------------------------------------------------------------------------------

const SETTINGS_FIELDS: Record<string, number> = {
  artist_name: 120,
  hero_kicker: 160,
  hero_statement: 600,
  intro_heading: 160,
  intro_body: 4000,
  room_one_title: 120,
  room_two_title: 120,
  closing_heading: 160,
  closing_body: 1200,
  contact_email: 200,
  instagram_url: 300,
  extra_link_label: 80,
  extra_link_url: 300,
  about_kicker: 120,
  about_title: 200,
  about_lede: 1200,
  about_portrait_caption: 300,
  meta_description: 300,
};

export async function saveSettings(
  input: Partial<SiteSettings> & { portrait?: { path: string | null; width: number | null; height: number | null } },
): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    const row: Record<string, unknown> = { id: 1 };
    for (const [key, max] of Object.entries(SETTINGS_FIELDS)) {
      if (key in input) row[key] = text((input as Record<string, unknown>)[key], max);
    }
    if ("artist_name" in input && !row.artist_name) throw new Error("The artist name can't be empty.");
    for (const key of ["instagram_url", "extra_link_url"]) {
      const v = row[key];
      if (typeof v === "string" && !/^https?:\/\//i.test(v)) throw new Error("Links must start with https://");
    }
    if (typeof row.contact_email === "string" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact_email)) {
      throw new Error("That email address doesn't look right.");
    }

    let oldPortrait: string | null = null;
    if (input.portrait) {
      const { data } = await supabase.from("site_settings").select("about_portrait_path").eq("id", 1).maybeSingle();
      oldPortrait = data?.about_portrait_path ?? null;
      const path = input.portrait.path ? safePath(input.portrait.path) : null;
      if (input.portrait.path && !path) throw new Error("The portrait upload is invalid.");
      row.about_portrait_path = path;
      row.about_portrait_width = path ? Math.round(input.portrait.width ?? 0) || null : null;
      row.about_portrait_height = path ? Math.round(input.portrait.height ?? 0) || null : null;
    }

    const { error } = await supabase.from("site_settings").upsert(row, { onConflict: "id" });
    if (error) throw new Error(`Could not save: ${error.message}`);
    if (oldPortrait && oldPortrait !== row.about_portrait_path) {
      await removeFiles(supabase, { public: [oldPortrait], originals: [] });
    }
    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------------------------
//  About page
// ---------------------------------------------------------------------------------------------

export interface AboutSectionInput {
  id: string;
  kind: AboutSectionKind;
  heading: string;
  body: string;
  image_path: string | null;
  image_caption: string;
  image_width: number | null;
  image_height: number | null;
}

export async function saveAboutSections(sections: AboutSectionInput[]): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!Array.isArray(sections) || sections.length > 60) throw new Error("Too many sections.");

    const { data: existing } = await supabase.from("about_sections").select("id, image_path");
    const keep = new Set<string>();
    const rows = sections.map((s, i) => {
      if (!UUID.test(s.id)) throw new Error("A section reference isn't valid.");
      keep.add(s.id);
      const image = s.image_path ? safePath(s.image_path) : null;
      if (s.image_path && !image) throw new Error("An uploaded photograph path is invalid.");
      return {
        id: s.id,
        kind: s.kind === "quote" ? "quote" : "chapter",
        heading: s.kind === "quote" ? null : text(s.heading, 200),
        body: (typeof s.body === "string" ? s.body.trim() : "").slice(0, 20000),
        image_path: s.kind === "quote" ? null : image,
        image_caption: s.kind === "quote" || !image ? null : text(s.image_caption, 300),
        image_width: image ? Math.round(s.image_width ?? 0) || null : null,
        image_height: image ? Math.round(s.image_height ?? 0) || null : null,
        display_order: (i + 1) * 10,
      };
    });

    if (rows.length) {
      const { error } = await supabase.from("about_sections").upsert(rows, { onConflict: "id" });
      if (error) throw new Error(`Could not save the About page: ${error.message}`);
    }
    const removed = (existing ?? []).filter((e) => !keep.has(e.id));
    if (removed.length) {
      const { error } = await supabase.from("about_sections").delete().in("id", removed.map((r) => r.id));
      if (error) throw new Error(`Could not remove a section: ${error.message}`);
    }
    // Clean up photographs that are no longer used.
    const stillUsed = new Set(rows.map((r) => r.image_path).filter(Boolean));
    const orphaned = (existing ?? []).map((e) => e.image_path).filter((p): p is string => !!p && !stillUsed.has(p));
    if (orphaned.length) await removeFiles(supabase, { public: orphaned, originals: [] });

    updateTag(GALLERY_TAG);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Discard files uploaded during an edit that was then abandoned or failed to save. */
export async function discardUploads(paths: { public: string[]; originals: string[] }): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    await removeFiles(supabase, {
      public: paths.public.map(safePath).filter((p): p is string => !!p),
      originals: paths.originals.map(safePath).filter((p): p is string => !!p),
    });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------------------------
//  Print orders
// ---------------------------------------------------------------------------------------------

/** Emails a paid order's invoice to the customer (again, if it was already sent). */
export async function resendInvoice(orderId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const { getOrder, sendInvoiceEmail } = await import("@/lib/shop/orders");
    const order = await getOrder(orderId);
    if (!order) throw new Error("Order not found.");
    if (order.status !== "paid") throw new Error("This order hasn't been paid, so there's no invoice to send.");
    if (order.source === "manual") throw new Error("This order was recorded by hand, so its invoice isn't emailed from here.");
    const result = await sendInvoiceEmail(order, { resend: Boolean(order.email_sent_at) });
    if (result.status === "in-progress") throw new Error("The invoice is being sent right now. Refresh in a minute.");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export type PastOrderResult = { ok: true; customer: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Pounds as typed ("12", "12.5", "£1,250.00") to pence, or null if it isn't an amount. */
function toPence(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  if (typeof v !== "string") return null;
  const t = v.replace(/[£,\s]/g, "");
  if (!t) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/**
 * Records an order that was paid outside the website (before the shop existed, or by bank
 * transfer), so the customer and their invoice live in the dashboard with everyone else's.
 * Nothing is emailed. The invoice PDF that was sent can be attached to keep the exact copy.
 */
export async function recordPastOrder(form: FormData): Promise<PastOrderResult> {
  try {
    await requireAdmin();
    const { getSecretClient, isSecretKeyConfigured } = await import("@/lib/supabase/secret");
    if (!isSecretKeyConfigured) throw new Error("Add SUPABASE_SECRET_KEY in Vercel first.");
    const { normalisePostcode } = await import("@/lib/shop/rules");

    const text = (name: string, max: number) => String(form.get(name) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const errors: Record<string, string> = {};

    const invoiceNumber = text("invoice_number", 40).toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-/]{1,39}$/.test(invoiceNumber)) errors.invoice_number = "Enter the invoice number, like INV-2026-001.";
    const date = text("date", 10);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : null;
    if (!day || Number.isNaN(day.getTime()) || day.getTime() > Date.now() + 86_400_000) errors.date = "Pick the date on the invoice.";

    const name = text("name", 100);
    if (name.length < 2) errors.name = "Enter the customer's name.";
    const email = text("email", 200).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "Enter the customer's email address.";
    const postcodeRaw = text("postcode", 12);
    const postcode = normalisePostcode(postcodeRaw) ?? postcodeRaw.toUpperCase();

    let rawItems: unknown = [];
    try {
      rawItems = JSON.parse(String(form.get("items") ?? "[]"));
    } catch {
      rawItems = [];
    }
    const items: { title: string; size_label?: string; quantity: number; unit_price: number; amount: number }[] = [];
    if (Array.isArray(rawItems)) {
      for (const raw of rawItems.slice(0, 30)) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        const title = typeof r.title === "string" ? r.title.replace(/\s+/g, " ").trim().slice(0, 140) : "";
        const size = typeof r.size === "string" ? r.size.replace(/\s+/g, " ").trim().slice(0, 80) : "";
        const quantity = Math.floor(Number(r.quantity));
        const unit = toPence(r.unitPrice);
        if (!title && !size && unit === 0) continue; // an empty row
        if (!title || !(quantity >= 1 && quantity <= 999) || unit === null) {
          errors.items = "Each item needs a description, a quantity and a price.";
          continue;
        }
        items.push({ title, ...(size ? { size_label: size } : {}), quantity, unit_price: unit, amount: unit * quantity });
      }
    }
    if (!items.length && !errors.items) errors.items = "Add at least one item.";
    const delivery = toPence(form.get("delivery"));
    if (delivery === null) errors.delivery = "Enter the delivery charge in pounds, or 0.";

    const pdf = form.get("pdf");
    let pdfBytes: Buffer | null = null;
    if (pdf instanceof File && pdf.size > 0) {
      if (pdf.size > 4 * 1024 * 1024) errors.pdf = "The PDF must be under 4 MB.";
      else {
        pdfBytes = Buffer.from(await pdf.arrayBuffer());
        if (pdfBytes.subarray(0, 5).toString("latin1") !== "%PDF-") errors.pdf = "That file isn't a PDF.";
      }
    }

    if (Object.keys(errors).length) return { ok: false, error: "Some details need checking.", fieldErrors: errors };

    const subtotal = items.reduce((n, i) => n + i.amount, 0);
    const when = day!.toISOString();
    const db = getSecretClient();
    const { data, error } = await db
      .from("orders")
      .insert({
        status: "paid",
        source: "manual",
        customer_name: name,
        email,
        phone: text("phone", 30) || null,
        address_line1: text("line1", 120),
        address_line2: text("line2", 120) || null,
        city: text("city", 80),
        postcode,
        items,
        subtotal,
        delivery,
        total: subtotal + delivery!,
        invoice_number: invoiceNumber,
        payment_method: text("payment_method", 60) || null,
        notes: String(form.get("notes") ?? "").trim().slice(0, 2000) || null,
        paid_at: when,
        created_at: when,
      })
      .select("id")
      .single();
    if (error) {
      if (/invoice_number/.test(error.message) && /duplicate|unique/i.test(error.message)) {
        return { ok: false, error: "Some details need checking.", fieldErrors: { invoice_number: "An order with this invoice number is already recorded." } };
      }
      if (/source|payment_method|notes/.test(error.message)) {
        throw new Error("The orders table needs updating. In Supabase, run supabase/migrations/20261226000000_orders.sql again, then try again.");
      }
      throw new Error(`Could not save the order: ${error.message}`);
    }

    if (pdfBytes) {
      const path = `manual/${data.id}.pdf`;
      const { error: upload } = await db.storage.from("invoices").upload(path, pdfBytes, { contentType: "application/pdf", upsert: true });
      if (upload) console.warn("[admin] could not store the invoice PDF:", upload.message);
      else await db.from("orders").update({ invoice_path: path }).eq("id", data.id);
    }
    return { ok: true, customer: email };
  } catch (e) {
    return fail(e);
  }
}

/** Deletes an order that was recorded by hand (website orders can't be deleted). */
export async function deletePastOrder(orderId: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    if (!UUID.test(orderId)) throw new Error("Unknown order.");
    const { getSecretClient } = await import("@/lib/supabase/secret");
    const db = getSecretClient();
    const { data, error } = await db.from("orders").delete().eq("id", orderId).eq("source", "manual").select("invoice_path");
    if (error) throw new Error(`Could not delete: ${error.message}`);
    if (!data?.length) throw new Error("Only orders you recorded by hand can be deleted.");
    const path = (data[0] as { invoice_path: string | null }).invoice_path;
    if (path) await db.storage.from("invoices").remove([path]);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------------------------
//  Commission requests
// ---------------------------------------------------------------------------------------------

const COMMISSION_STATUS_VALUES = ["new", "replied", "in-progress", "done", "declined"];

export async function updateCommission(id: string, change: { status?: string; notes?: string }): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Unknown request.");
    const row: Record<string, unknown> = {};
    if (change.status !== undefined) {
      if (!COMMISSION_STATUS_VALUES.includes(change.status)) throw new Error("Unknown status.");
      row.status = change.status;
    }
    if (change.notes !== undefined) row.notes = change.notes.trim().slice(0, 4000) || null;
    const { error } = await supabase.from("commissions").update(row).eq("id", id);
    if (error) throw new Error(`Could not save: ${error.message}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export type AddCommissionResult = { ok: true; ref: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };

/**
 * A commission that came in somewhere other than the website (TikTok, in person, …), added by
 * hand so it sits in the Commissions tab with a reference number like the rest. Nothing is emailed.
 */
export async function addCommission(form: FormData): Promise<AddCommissionResult> {
  try {
    await requireAdmin();
    const { getSecretClient, isSecretKeyConfigured } = await import("@/lib/supabase/secret");
    if (!isSecretKeyConfigured) throw new Error("Add SUPABASE_SECRET_KEY in Vercel first.");
    const { newCommissionRef, sniffImage } = await import("@/lib/commission-ref");
    const { COMMISSION_SOURCES, MAX_COMMISSION_PHOTOS, MAX_COMMISSION_PHOTO_BYTES } = await import("@/content/commissions");

    const text = (name: string, max: number) => String(form.get(name) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
    const errors: Record<string, string> = {};

    const name = text("name", 100);
    if (!name) errors.name = "Enter their name.";
    const source = text("source", 20);
    if (!COMMISSION_SOURCES.some((x) => x.value === source)) errors.source = "Choose where they got in touch.";
    const contact = text("contact", 120);
    const email = text("email", 200).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = "That email address doesn't look right.";
    const message = String(form.get("message") ?? "").trim().slice(0, 4000);
    if (message.length < 3) errors.message = "Write what they'd like painted.";
    const status = text("status", 20) || "new";
    if (!COMMISSION_STATUS_VALUES.includes(status)) errors.status = "Choose a status.";
    const date = text("date", 10);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00Z`) : null;
    if (!day || Number.isNaN(day.getTime()) || day.getTime() > Date.now() + 86_400_000) errors.date = "Pick the date they got in touch.";
    const notes = String(form.get("notes") ?? "").trim().slice(0, 4000) || null;

    const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    const photos: { content: Buffer; type: string; ext: string }[] = [];
    if (files.length > MAX_COMMISSION_PHOTOS) errors.photos = `Add at most ${MAX_COMMISSION_PHOTOS} photos.`;
    else {
      for (const f of files) {
        if (f.size > MAX_COMMISSION_PHOTO_BYTES * 1.5) {
          errors.photos = "One of the photos is too large.";
          break;
        }
        const content = Buffer.from(await f.arrayBuffer());
        const kind = sniffImage(content);
        if (!kind) {
          errors.photos = "Photos need to be JPEG, PNG or WebP images.";
          break;
        }
        photos.push({ content, ...kind });
      }
    }
    if (Object.keys(errors).length) return { ok: false, error: "Some details need checking.", fieldErrors: errors };

    const db = getSecretClient();
    let ref = "";
    for (let attempt = 0; attempt < 4 && !ref; attempt++) {
      const candidate = newCommissionRef();
      const { error } = await db.from("commissions").insert({
        ref: candidate,
        name,
        email: email || null,
        message,
        status,
        notes,
        source,
        contact: contact || null,
        email_sent: false,
        created_at: day!.toISOString(),
      });
      if (!error) ref = candidate;
      else if (error.code !== "23505") {
        if (/source|contact|email/.test(error.message) && /column|null value|violates/i.test(error.message)) {
          throw new Error(
            "The commissions table needs updating. In Supabase, run supabase/migrations/20261230000000_commission_sources.sql, then try again.",
          );
        }
        throw new Error(`Could not save the commission: ${error.message}`);
      }
    }
    if (!ref) throw new Error("Could not make a reference number. Please try again.");

    const paths: string[] = [];
    for (const [i, p] of photos.entries()) {
      const path = `${ref}/${i + 1}.${p.ext}`;
      const { error } = await db.storage.from("commission-photos").upload(path, p.content, { contentType: p.type, upsert: false });
      if (error) console.warn("[admin] commission photo upload failed:", error.message);
      else paths.push(path);
    }
    if (paths.length) await db.from("commissions").update({ photo_paths: paths }).eq("ref", ref);
    return { ok: true, ref };
  } catch (e) {
    return fail(e);
  }
}

/** Deletes a commission and its reference photos. */
export async function deleteCommission(id: string): Promise<ActionResult> {
  try {
    const supabase = await requireAdmin();
    if (!UUID.test(id)) throw new Error("Unknown request.");
    const { data, error } = await supabase.from("commissions").delete().eq("id", id).select("photo_paths");
    if (error) throw new Error(`Could not delete: ${error.message}`);
    const photos = ((data?.[0] as { photo_paths?: string[] } | undefined)?.photo_paths ?? []).filter(Boolean);
    if (photos.length) {
      const { error: rm } = await supabase.storage.from("commission-photos").remove(photos);
      if (rm) console.warn("[admin] could not remove commission photos:", rm.message);
    }
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------------------------------
//  Storage helpers
// ---------------------------------------------------------------------------------------------

type Client = Awaited<ReturnType<typeof requireAdmin>>;

async function removeFiles(supabase: Client, paths: { public: string[]; originals: string[] }) {
  // Storage clean-up is best effort: a leftover file never breaks the gallery.
  if (paths.public.length) {
    const { error } = await supabase.storage.from(BUCKET_PUBLIC).remove(paths.public);
    if (error) console.warn("[admin] could not remove files:", error.message);
  }
  if (paths.originals.length) {
    const { error } = await supabase.storage.from(BUCKET_ORIGINALS).remove(paths.originals);
    if (error) console.warn("[admin] could not remove originals:", error.message);
  }
}

async function removeFolder(supabase: Client, bucket: string, folder: string) {
  const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 1000 });
  if (error || !data?.length) return;
  const { error: rmError } = await supabase.storage.from(bucket).remove(data.map((f) => `${folder}/${f.name}`));
  if (rmError) console.warn(`[admin] could not empty ${bucket}/${folder}:`, rmError.message);
}
