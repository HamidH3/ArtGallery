"use server";

import { createHash, randomInt } from "node:crypto";
import { headers } from "next/headers";
import { COMMISSIONS_EMAIL, MAX_COMMISSION_PHOTO_BYTES, MAX_COMMISSION_PHOTOS } from "@/content/commissions";
import { TIKTOK_HANDLE } from "@/content/about";
import { isMailConfigured, sendMail } from "@/lib/mail";
import { getSecretClient, isSecretKeyConfigured } from "@/lib/supabase/secret";

export type CommissionResult = { ok: true; ref: string; copied: boolean } | { ok: false; error: string };

const PER_VISITOR_PER_HOUR = 3;
const ALL_VISITORS_PER_HOUR = 40;
const REF_LETTERS = "ACDEFGHJKMNPQRTUVWXY34679"; // no 0/O, 1/I/L, 2/Z, 5/S, 8/B

function newRef() {
  const now = new Date();
  const yymm = `${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  let tail = "";
  for (let i = 0; i < 4; i++) tail += REF_LETTERS[randomInt(REF_LETTERS.length)];
  return `HH-${yymm}-${tail}`;
}

/** What kind of image the bytes really are (the browser's label can't be trusted). */
function sniffImage(b: Buffer): { type: string; ext: string } | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: "image/png", ext: "png" };
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

function field(form: FormData, name: string, max: number) {
  const v = form.get(name);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const unavailable = `Requests can't be sent from the website right now. Please message me on TikTok at @${TIKTOK_HANDLE} instead.`;

/**
 * A visitor's commission request: saved with a reference number, emailed to the gallery with
 * any photos attached, and confirmed to the visitor by email.
 */
export async function submitCommission(form: FormData): Promise<CommissionResult> {
  // Bots fill in every field, including this hidden one; people never see it.
  if (field(form, "company", 200)) return { ok: true, ref: newRef(), copied: false };

  const name = field(form, "name", 100).replace(/[\r\n]+/g, " ");
  const email = field(form, "email", 200);
  const message = field(form, "message", 4000);
  if (!name) return { ok: false, error: "Please add your name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: false, error: "Please check your email address; I need it to reply." };
  if (message.length < 10) return { ok: false, error: "Please tell me a little more about what you'd like painted." };

  const files = form.getAll("photos").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f && f.size > 0);
  if (files.length > MAX_COMMISSION_PHOTOS) return { ok: false, error: `Please send at most ${MAX_COMMISSION_PHOTOS} photos.` };
  const photos: { content: Buffer; type: string; ext: string }[] = [];
  for (const f of files) {
    if (f.size > MAX_COMMISSION_PHOTO_BYTES) return { ok: false, error: "One of the photos is too large. Please try a smaller one." };
    const content = Buffer.from(await f.arrayBuffer());
    const kind = sniffImage(content);
    if (!kind) return { ok: false, error: "Photos need to be JPEG, PNG or WebP images." };
    photos.push({ content, ...kind });
  }

  if (!isSecretKeyConfigured && !isMailConfigured) return { ok: false, error: unavailable };

  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim();
  const ipHash = ip ? createHash("sha256").update(`hh-commissions:${ip}`).digest("hex").slice(0, 32) : null;

  let ref = newRef();
  const photoPaths: string[] = [];
  let saved = false;

  if (isSecretKeyConfigured) {
    const db = getSecretClient();
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const [{ count: mine }, { count: all }] = await Promise.all([
      ipHash
        ? db.from("commissions").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hourAgo)
        : Promise.resolve({ count: 0 }),
      db.from("commissions").select("id", { count: "exact", head: true }).gte("created_at", hourAgo),
    ]);
    if ((mine ?? 0) >= PER_VISITOR_PER_HOUR) {
      return { ok: false, error: "You've already sent a few requests. I'll reply to those first; please try again in an hour if you need to." };
    }
    if ((all ?? 0) >= ALL_VISITORS_PER_HOUR) return { ok: false, error: "Lots of requests are arriving right now. Please try again in an hour." };

    for (let attempt = 0; attempt < 4 && !saved; attempt++) {
      if (attempt) ref = newRef();
      const { error } = await db.from("commissions").insert({ ref, name, email, message, ip_hash: ipHash });
      if (!error) saved = true;
      else if (error.code !== "23505") {
        console.error("[commissions] could not save:", error.message);
        break;
      }
    }

    if (saved) {
      for (const [i, p] of photos.entries()) {
        const path = `${ref}/${i + 1}.${p.ext}`;
        const { error } = await db.storage.from("commission-photos").upload(path, p.content, { contentType: p.type, upsert: false });
        if (error) console.error("[commissions] photo upload failed:", error.message);
        else photoPaths.push(path);
      }
      if (photoPaths.length) await db.from("commissions").update({ photo_paths: photoPaths }).eq("ref", ref);
    }
  }

  let emailed = false;
  let copied = false;
  if (isMailConfigured) {
    const attachments = photos.map((p, i) => ({ filename: `${ref}-photo-${i + 1}.${p.ext}`, content: p.content, contentType: p.type }));
    const lines = [
      `New commission request: ${ref}`,
      "",
      `From: ${name} <${email}>`,
      `Photos: ${photos.length || "none"}`,
      "",
      message,
      "",
      "Reply to this email to answer them directly.",
      saved ? "It's also in your dashboard under Commissions." : "",
    ];
    try {
      await sendMail({
        to: COMMISSIONS_EMAIL,
        replyTo: { name, address: email },
        subject: `Commission request ${ref} from ${name}`,
        text: lines.join("\n"),
        html: `<p style="font:16px Georgia,serif">New commission request <b>${ref}</b></p>
<p style="font:15px Georgia,serif">From <b>${escapeHtml(name)}</b> &lt;${escapeHtml(email)}&gt;<br>Photos: ${photos.length || "none"}</p>
<blockquote style="font:15px Georgia,serif;border-left:3px solid #a8864b;margin:0;padding:4px 14px;white-space:pre-wrap">${escapeHtml(message)}</blockquote>
<p style="font:14px Georgia,serif;color:#666">Reply to this email to answer ${escapeHtml(name)} directly.${saved ? " It's also in your dashboard under Commissions." : ""}</p>`,
        attachments,
      });
      emailed = true;
    } catch (e) {
      console.error("[commissions] email to the gallery failed:", e instanceof Error ? e.message : e);
    }
    if (emailed) {
      // A copy for the visitor, with their reference number.
      try {
        await sendMail({
          to: email,
          replyTo: COMMISSIONS_EMAIL,
          subject: `Your commission request ${ref}`,
          text: `Hi ${name.split(" ")[0]},\n\nThank you for your commission request. I'll read it and get back to you at this address soon.\n\nYour reference number is ${ref}.\n\nWhat you sent:\n\n${message}\n\nHH`,
          html: `<p style="font:16px Georgia,serif">Hi ${escapeHtml(name.split(" ")[0]!)},</p>
<p style="font:16px Georgia,serif">Thank you for your commission request. I'll read it and get back to you at this address soon.</p>
<p style="font:16px Georgia,serif">Your reference number is <b>${ref}</b>.</p>
<p style="font:14px Georgia,serif;color:#666">What you sent:</p>
<blockquote style="font:15px Georgia,serif;border-left:3px solid #a8864b;margin:0;padding:4px 14px;white-space:pre-wrap">${escapeHtml(message)}</blockquote>
<p style="font:16px Georgia,serif">HH</p>`,
        });
        copied = true;
      } catch (e) {
        console.error("[commissions] confirmation email failed:", e instanceof Error ? e.message : e);
      }
    }
    if (saved && emailed) await getSecretClient().from("commissions").update({ email_sent: true }).eq("ref", ref);
  }

  if (!saved && !emailed) return { ok: false, error: unavailable };
  return { ok: true, ref, copied };
}
