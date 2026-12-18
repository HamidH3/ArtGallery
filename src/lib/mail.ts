import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { COMMISSIONS_EMAIL } from "@/content/commissions";

/**
 * Email is sent through the gallery's Gmail account. GMAIL_APP_PASSWORD is a 16-letter
 * "app password" made in that Google account (not its normal password); keep it in Vercel
 * as a Secret. GMAIL_USER defaults to the commissions address.
 */
const user = (process.env.GMAIL_USER || COMMISSIONS_EMAIL).trim();
const pass = (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");

export const isMailConfigured = Boolean(user && pass);

let transport: Transporter | null = null;

function getTransport() {
  transport ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transport;
}

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string | { name: string; address: string };
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}

export async function sendMail(mail: Mail) {
  if (!isMailConfigured) throw new Error("Email isn't set up yet (GMAIL_APP_PASSWORD is missing).");
  await getTransport().sendMail({ from: { name: "HH Art Gallery", address: user }, ...mail });
}
