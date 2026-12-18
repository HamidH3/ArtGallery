import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { COMMISSIONS_EMAIL } from "@/content/commissions";

/**
 * Email for commission requests. Two ways to send, set up in Vercel as Secrets:
 *
 *  - Resend (preferred): RESEND_API_KEY. Mail comes from RESEND_FROM, by default
 *    "HH Art Gallery <commissions@hhartgallery.website>", once that domain is verified in Resend.
 *  - Gmail: GMAIL_APP_PASSWORD, an app password for GMAIL_USER (defaults to the commissions
 *    address). Used only when there's no Resend key.
 */
const resendKey = (process.env.RESEND_API_KEY ?? "").trim();
const resendFrom = (process.env.RESEND_FROM || "HH Art Gallery <commissions@hhartgallery.website>").trim();
const gmailUser = (process.env.GMAIL_USER || COMMISSIONS_EMAIL).trim();
const gmailPass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");

export const mailProvider: "resend" | "gmail" | null = resendKey ? "resend" : gmailUser && gmailPass ? "gmail" : null;
export const isMailConfigured = mailProvider !== null;

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | { name: string; address: string };
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

export async function sendMail(mail: Mail) {
  if (mailProvider === "resend") return sendWithResend(mail);
  if (mailProvider === "gmail") return sendWithGmail(mail);
  throw new Error("Email isn't set up yet (add RESEND_API_KEY in Vercel).");
}

// ---------------------------------------------------------------------------------- Resend

function address(a: string | { name: string; address: string }) {
  return typeof a === "string" ? a : `${a.name.replace(/[<>"\r\n]/g, "")} <${a.address}>`;
}

async function sendWithResend(mail: Mail, from = resendFrom): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [mail.to],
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
  await transport.sendMail({ from: { name: "HH Art Gallery", address: gmailUser }, ...mail });
}
