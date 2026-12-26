import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { COMMISSIONS_EMAIL } from "@/content/commissions";

/**
 * Email for invoices and commission requests. Two ways to send, set up in Vercel as Secrets:
 *
 *  - Gmail (preferred): GMAIL_APP_PASSWORD, an app password for GMAIL_USER (defaults to
 *    hhartgall3ry@gmail.com). Customers get mail from the gallery's own Gmail address, and a copy
 *    of everything sent sits in that account's Sent folder.
 *  - Resend: RESEND_API_KEY. Used when there's no Gmail app password, or if Gmail refuses a
 *    message. Mail comes from RESEND_FROM (or the sender each email asks for) on the verified
 *    hhartgallery.website domain, with replies going to the Gmail address.
 */
const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
const resendFrom = (process.env.RESEND_FROM || "HH Art Gallery <commissions@hhartgallery.website>").trim();
const gmailUser = (process.env.GMAIL_USER || COMMISSIONS_EMAIL).trim();
const gmailPass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");

const gmailReady = Boolean(gmailUser && gmailPass);
export const mailProvider: "resend" | "gmail" | null = gmailReady ? "gmail" : resendKey ? "resend" : null;
export const isMailConfigured = mailProvider !== null;

export interface Mail {
  to: string;
  /** Overrides the default sender, e.g. "HH Art Gallery <orders@hhartgallery.website>". */
  from?: string;
  bcc?: string;
  /** Resend ignores a repeat with the same key for 24 hours, so the same email is never sent twice. */
  idempotencyKey?: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | { name: string; address: string };
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

/** The address customers see mail coming from. */
export const senderAddress = mailProvider === "gmail" ? gmailUser : null;

export async function sendMail(mail: Mail) {
  if (gmailReady) {
    try {
      return await sendWithGmail(mail);
    } catch (e) {
      // A wrong or revoked app password shouldn't stop invoices going out.
      if (!resendKey) throw e;
      console.warn("[mail] Gmail refused the email; sending through Resend instead:", e instanceof Error ? e.message : e);
    }
  }
  if (resendKey) return sendWithResend(mail);
  throw new Error("Email isn't set up yet (add GMAIL_APP_PASSWORD or RESEND_API_KEY in Vercel).");
}

// ---------------------------------------------------------------------------------- Resend

function address(a: string | { name: string; address: string }) {
  return typeof a === "string" ? a : `${a.name.replace(/[<>"\r\n]/g, "")} <${a.address}>`;
}

async function sendWithResend(mail: Mail, from = mail.from || resendFrom): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
      ...(mail.idempotencyKey ? { "Idempotency-Key": mail.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from,
      to: [mail.to],
      bcc: mail.bcc ? [mail.bcc] : undefined,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      reply_to: mail.replyTo ? [address(mail.replyTo)] : undefined,
      attachments: mail.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64"), content_type: a.contentType })),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (res.ok) return;
  const detail = await res.text().catch(() => "");
  // Until the domain is verified, Resend only lets an account send to its own address from
  // its test sender. Keep the gallery's own notifications flowing in the meantime.
  if (from !== "onboarding@resend.dev" && mail.to === COMMISSIONS_EMAIL && /domain|verif|testing/i.test(detail)) {
    console.warn("[mail] sender domain not verified yet; sending the gallery's copy from Resend's test address");
    return sendWithResend(mail, "HH Art Gallery <onboarding@resend.dev>");
  }
  throw new Error(`Resend refused the email (${res.status}): ${detail.slice(0, 300)}`);
}

// ---------------------------------------------------------------------------------- Gmail

let transport: Transporter | null = null;

async function sendWithGmail(mail: Mail) {
  transport ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: gmailUser, pass: gmailPass },
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  const { idempotencyKey: _key, from: _from, bcc, replyTo, ...rest } = mail;
  await transport.sendMail({
    ...rest,
    from: { name: "HH Art Gallery", address: gmailUser },
    // The Sent folder already keeps a copy, so don't copy the gallery's own address in again.
    bcc: bcc && bcc.toLowerCase() !== gmailUser.toLowerCase() ? bcc : undefined,
    replyTo: replyTo && (typeof replyTo === "string" ? replyTo : replyTo.address).toLowerCase() !== gmailUser.toLowerCase() ? replyTo : undefined,
  });
}
