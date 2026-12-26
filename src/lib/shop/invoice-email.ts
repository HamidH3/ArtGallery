import "server-only";
import { TIKTOK_HANDLE } from "@/content/about";
import { DELIVERY } from "@/content/prints";
import type { Order } from "./orders";

/**
 * The order email that carries the invoice PDF. Table-based HTML with inline styles (what
 * Gmail and Outlook render reliably), plus a plain-text version.
 */

const SITE = "https://www.hhartgallery.website";
const LOGO = `${SITE}/hh-logo.png`;
const TIKTOK = `https://www.tiktok.com/@${TIKTOK_HANDLE}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const money = (pence: number) => `£${(pence / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

export function buildInvoiceEmail(order: Order) {
  const first = order.customer_name.split(" ")[0] || order.customer_name;
  const subject = `Your HH print order – invoice ${order.invoice_number}`;
  const address = [order.customer_name, order.address_line1, order.address_line2, order.city, order.postcode, "United Kingdom"].filter(
    Boolean,
  ) as string[];

  // ------------------------------------------------------------------ plain text
  const sizeOf = (i: Order["items"][number]) => (i.size_label ? (i.paper_name ? `${i.size_label} (${i.paper_name})` : i.size_label) : "");
  const rows = order.items.map((i) => `- ${[i.title, sizeOf(i)].filter(Boolean).join(" · ")} · ${i.quantity} · ${money(i.amount)}`);
  const text = [
    `Hi ${first},`,
    "",
    "Thank you so much for your order. It really means a lot that one of my paintings will be hanging in your home.",
    "",
    "Your invoice is attached, and here's a quick summary:",
    "",
    "Print · size · qty · amount",
    ...rows,
    `${DELIVERY.label}: ${money(order.delivery)}`,
    `Total paid: ${money(order.total)}`,
    "",
    "Delivering to:",
    ...address,
    "",
    "Each print is made to order, so yours will be posted within 5 working days by tracked delivery, and I'll let you know when it's on its way.",
    "",
    "If anything isn't quite right, just reply to this email and I'll sort it out.",
    "",
    "Warm wishes,",
    "",
    "HH",
    "Original Fine Art & Commissions",
    `hhartgallery.website | TikTok @${TIKTOK_HANDLE}`,
  ].join("\n");

  // ------------------------------------------------------------------ HTML
  const font = "font-family:Calibri,Carlito,'Segoe UI',Arial,sans-serif;";
  const p = (inner: string) => `<p style="margin:0 0 16px;${font}font-size:16px;line-height:1.55;color:#262626;">${inner}</p>`;
  const cell = (inner: string, opts: { right?: boolean; bold?: boolean; bg?: string; small?: string } = {}) =>
    `<td style="padding:9px 10px;border-bottom:1px solid #D9CFC4;${font}font-size:14px;line-height:1.35;color:#262626;vertical-align:top;${
      opts.right ? "text-align:right;white-space:nowrap;" : "text-align:left;"
    }${opts.bold ? "font-weight:bold;" : ""}${opts.bg ? `background:${opts.bg};` : ""}">${inner}${
      opts.small ? `<br><span style="font-size:12px;color:#6B6B6B;">${opts.small}</span>` : ""
    }</td>`;
  const head = (label: string, right = false) =>
    `<th style="padding:8px 10px;background:#4A2F1F;color:#ffffff;${font}font-size:11px;letter-spacing:2px;font-weight:bold;text-align:${
      right ? "right" : "left"
    };">${label}</th>`;

  const itemRows = order.items
    .map(
      (i) =>
        `<tr>${cell(esc(i.title))}${cell(esc(sizeOf(i)))}${cell(String(i.quantity), { right: true })}${cell(
          money(i.amount),
          { right: true },
        )}</tr>`,
    )
    .join("");

  const summary = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 20px;">
  <thead><tr>${head("PRINT")}${head("SIZE")}${head("QTY", true)}${head("AMOUNT", true)}</tr></thead>
  <tbody>
    ${itemRows}
    <tr><td colspan="3" style="padding:9px 10px;border-bottom:1px solid #D9CFC4;${font}font-size:14px;color:#262626;">Delivery: ${esc(
      DELIVERY.label,
    )}</td>${cell(money(order.delivery), { right: true })}</tr>
    <tr><td colspan="3" style="padding:9px 10px;border-bottom:1px solid #D9CFC4;background:#F5EFE8;${font}font-size:14px;font-weight:bold;color:#262626;">Total paid</td>${cell(
      money(order.total),
      { right: true, bold: true, bg: "#F5EFE8" },
    )}</tr>
  </tbody>
</table>
<p style="margin:0 0 4px;${font}font-size:13px;font-weight:bold;color:#4A2F1F;letter-spacing:0.5px;">Delivering to:</p>
<p style="margin:0 0 22px;${font}font-size:15px;line-height:1.5;color:#262626;">${address.map(esc).join("<br>")}</p>`;

  const signature = `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:6px;">
  <tr>
    <td style="padding:0 14px 0 0;vertical-align:middle;">
      <img src="${LOGO}" width="64" height="81" alt="HH" style="display:block;width:64px;height:81px;border:0;border-radius:8px;">
    </td>
    <td style="padding:0 0 0 14px;border-left:1px solid #C9B48C;vertical-align:middle;">
      <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;letter-spacing:3px;color:#1C140E;line-height:1.2;">HH</div>
      <div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:14px;color:#8A6B3A;line-height:1.5;">Original Fine Art &amp; Commissions</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#6B5A45;line-height:1.5;">
        <a href="${SITE}" style="color:#6B5A45;text-decoration:none;">hhartgallery.website</a>
        &nbsp;|&nbsp;
        <a href="${TIKTOK}" style="color:#6B5A45;text-decoration:none;">TikTok @${esc(TIKTOK_HANDLE)}</a>
      </div>
    </td>
  </tr>
</table>`;

  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;background:#ffffff;">
  <tr><td align="center" style="padding:28px 16px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%;max-width:600px;">
      <tr><td style="text-align:left;">
        ${p(`Hi ${esc(first)},`)}
        ${p("Thank you so much for your order. It really means a lot that one of my paintings will be hanging in your home.")}
        ${p("Your invoice is attached, and here&rsquo;s a quick summary:")}
        ${summary}
        ${p("Each print is made to order, so yours will be posted within 5 working days by tracked delivery, and I&rsquo;ll let you know when it&rsquo;s on its way.")}
        ${p("If anything isn&rsquo;t quite right, just reply to this email and I&rsquo;ll sort it out.")}
        ${p("Warm wishes,")}
        ${signature}
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;

  return { subject, text, html };
}
