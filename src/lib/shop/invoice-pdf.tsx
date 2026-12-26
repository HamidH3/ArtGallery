import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  Document,
  Font,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import { COMMISSIONS_EMAIL } from "@/content/commissions";
import { TIKTOK_HANDLE } from "@/content/about";
import {
  DELIVERY,
  INVOICE_PRINT_DETAILS,
  INVOICE_TERMS,
  PAPER_SHORT,
  sizeById,
  sizeCm,
} from "@/content/prints";
import type { Order } from "./orders";

/**
 * The print-order invoice, matching the gallery's commission invoice: A4, espresso-brown
 * headings, Georgia-style serif (Gelasio) for display type and Calibri-style sans (Carlito)
 * for the rest. Fonts and the logo are read from the project (see outputFileTracingIncludes
 * in next.config.ts, which ships them with the server functions that make invoices).
 */

const BROWN = "#4A2F1F";
const CREAM = "#F5EFE8";
const TAUPE = "#D9CFC4";
const INK = "#262626";
const GREY = "#6B6B6B";
const GOLD = "#8A6B3A";
const GOLD_LIGHT = "#C9B48C";
const GREEN = "#2E6B45";

// Written out in full so the build can see exactly which files these are.
const font = (name: string) => path.join(process.cwd(), "src/assets/invoice", `${name}.ttf`);

let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Gelasio",
    fonts: [
      { src: font("gelasio-400-normal") },
      { src: font("gelasio-400-italic"), fontStyle: "italic" },
      { src: font("gelasio-700-normal"), fontWeight: 700 },
      { src: font("gelasio-700-italic"), fontWeight: 700, fontStyle: "italic" },
    ],
  });
  Font.register({
    family: "Carlito",
    fonts: [
      { src: font("carlito-400-normal") },
      { src: font("carlito-400-italic"), fontStyle: "italic" },
      { src: font("carlito-700-normal"), fontWeight: 700 },
      { src: font("carlito-700-italic"), fontWeight: 700, fontStyle: "italic" },
    ],
  });
  // Never hyphenate names, titles or addresses.
  Font.registerHyphenationCallback((word) => [word]);
  fontsReady = true;
}

let logo: Buffer | null = null;
async function getLogo() {
  logo ??= await readFile(path.join(process.cwd(), "public/invoice-logo.png"));
  return logo;
}

const s = StyleSheet.create({
  // No lineHeight on the page or on Views: on the page it stops the page-number footer drawing,
  // and on a View it is inherited wrongly. Paragraphs that wrap set their own.
  page: {
    paddingTop: 42,
    paddingBottom: 56,
    paddingHorizontal: 54,
    fontFamily: "Carlito",
    fontSize: 10,
    color: INK,
  },
  body: {},
  serif: { fontFamily: "Gelasio" },
  header: { flexDirection: "row", alignItems: "center" },
  logo: { width: 40, height: 53.2, marginRight: 13 },
  who: { flexGrow: 1 },
  name: { fontFamily: "Gelasio", fontSize: 21, lineHeight: 1.1, color: INK },
  tag: { fontStyle: "italic", color: GREY, fontSize: 10 },
  invoiceWord: {
    fontFamily: "Gelasio",
    fontSize: 30,
    letterSpacing: 2.5,
    color: BROWN,
    lineHeight: 1,
    textAlign: "right",
  },
  rule: {
    borderBottomWidth: 2.5,
    borderBottomColor: BROWN,
    marginTop: 11,
    marginBottom: 13,
  },
  parts: { flexDirection: "row", gap: 30 },
  part: { flex: 1 },
  label: {
    fontSize: 8.5,
    fontWeight: 700,
    color: BROWN,
    marginBottom: 5,
    letterSpacing: 0.6,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 2.5,
  },
  metaKey: { color: GREY },
  metaVal: { fontWeight: 700, textAlign: "right" },
  paid: {
    borderWidth: 1.2,
    borderColor: GREEN,
    color: GREEN,
    borderRadius: 2.5,
    paddingHorizontal: 6,
    paddingTop: 2.4,
    paddingBottom: 0.2,
    fontWeight: 700,
    fontSize: 8.5,
    letterSpacing: 1.2,
  },
  h3: {
    fontFamily: "Gelasio",
    fontSize: 13,
    color: BROWN,
    borderBottomWidth: 1.2,
    borderBottomColor: BROWN,
    paddingBottom: 3.5,
    marginTop: 13,
    marginBottom: 6,
  },
  th: { flexDirection: "row", backgroundColor: BROWN },
  thCell: {
    color: "#FFFFFF",
    fontSize: 7.5,
    fontWeight: 700,
    letterSpacing: 1.5,
    paddingTop: 6,
    paddingBottom: 5,
    paddingHorizontal: 7,
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 0.75,
    borderBottomColor: TAUPE,
  },
  td: { paddingVertical: 5, paddingHorizontal: 7 },
  small: { fontSize: 8.5, color: GREY },
  right: { textAlign: "right" },
  totalRow: {
    flexDirection: "row",
    borderBottomWidth: 0.75,
    borderBottomColor: TAUPE,
  },
  totalLabel: { flexGrow: 1, paddingVertical: 5.5, paddingHorizontal: 7 },
  totalAmount: {
    width: "18%",
    paddingVertical: 5.5,
    paddingHorizontal: 7,
    textAlign: "right",
  },
  dueWrap: { flexDirection: "row", justifyContent: "flex-end", marginTop: 13 },
  due: {
    backgroundColor: BROWN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 14,
    width: 230,
  },
  dueLabel: {
    color: "#FFFFFF",
    fontSize: 8,
    fontWeight: 700,
    letterSpacing: 1.8,
  },
  dueAmount: {
    color: "#FFFFFF",
    fontFamily: "Gelasio",
    fontSize: 17,
    lineHeight: 1,
  },
  note: {
    fontStyle: "italic",
    color: GREY,
    fontSize: 9,
    textAlign: "right",
    marginTop: 5,
  },
  para: { fontSize: 9.5, lineHeight: 1.35 },
  term: { flexDirection: "row", fontSize: 9.2, marginBottom: 2.5, lineHeight: 1.3 },
  termNo: { width: 14 },
  close: {
    textAlign: "center",
    fontFamily: "Gelasio",
    fontStyle: "italic",
    fontSize: 11,
    color: BROWN,
    marginTop: 14,
    lineHeight: 1.4,
  },
  sig: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  sigLogo: { width: 30, height: 40, marginRight: 11 },
  sigText: {
    borderLeftWidth: 0.8,
    borderLeftColor: GOLD_LIGHT,
    paddingLeft: 11,
  },
  sigName: {
    fontFamily: "Gelasio",
    fontSize: 13,
    letterSpacing: 1.6,
    color: "#1C140E",
    lineHeight: 1.2,
  },
  sigTag: {
    fontFamily: "Gelasio",
    fontStyle: "italic",
    fontSize: 10,
    color: GOLD,
  },
  sigLinks: { fontSize: 9, color: "#6B5A45" },
  footer: {
    position: "absolute",
    left: 54,
    right: 54,
    bottom: 24,
    borderTopWidth: 0.75,
    borderTopColor: TAUPE,
    paddingTop: 6,
    textAlign: "center",
    color: GREY,
    fontSize: 8.5,
  },
});

const COLS = {
  print: "36%",
  size: "21%",
  qty: "9%",
  unit: "16%",
  amount: "18%",
} as const;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/London",
});

function InvoiceDocument({ order, logo }: { order: Order; logo: Buffer }) {
  const count = order.items.reduce((n, i) => n + i.quantity, 0);
  const manual = order.source === "manual";
  const date = dateFormat.format(new Date(order.paid_at ?? order.created_at));
  const address = [
    order.address_line1,
    order.address_line2,
    order.city,
    order.postcode,
  ].filter(Boolean) as string[];
  const logoSrc = { data: logo, format: "png" as const };

  return (
    <Document
      title={`Invoice ${order.invoice_number}`}
      author="HH Art Gallery"
      subject="Print order"
      creator="hhartgallery.website"
      language="en-GB"
    >
      <Page size="A4" style={s.page}>
        <View style={s.body}>
          {/* Header */}
          <View style={s.header}>
            {/* eslint-disable-next-line jsx-a11y/alt-text */}
            <Image src={logoSrc} style={s.logo} />
            <View style={s.who}>
              <Text style={s.name}>HH</Text>
              <Text style={s.tag}>Original Fine Art &amp; Prints</Text>
              <Text style={{ color: GREY, fontSize: 10 }}>
                {COMMISSIONS_EMAIL}
              </Text>
            </View>
            <View>
              <Text style={s.invoiceWord}>INVOICE</Text>
              <Text style={[s.tag, s.right, { marginTop: 3 }]}>
                Print order
              </Text>
            </View>
          </View>
          <View style={s.rule} />

          {/* Who and what */}
          <View style={s.parts}>
            <View style={s.part}>
              <Text style={s.label}>BILL TO AND DELIVER TO</Text>
              <Text style={{ fontWeight: 700 }}>{order.customer_name}</Text>
              {address.map((line) => (
                <Text key={line}>{line}</Text>
              ))}
              {address.length ? <Text>United Kingdom</Text> : null}
              <Text style={{ marginTop: 3 }}>{order.email}</Text>
              {order.phone ? <Text>{order.phone}</Text> : null}
            </View>
            <View style={s.part}>
              <Text style={s.label}>INVOICE DETAILS</Text>
              <View style={s.metaRow}>
                <Text style={s.metaKey}>Invoice number</Text>
                <Text style={s.metaVal}>{order.invoice_number}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={s.metaKey}>Order date</Text>
                <Text style={s.metaVal}>{date}</Text>
              </View>
              <View style={s.metaRow}>
                <Text style={s.metaKey}>Payment</Text>
                <Text style={s.metaVal}>{order.payment_method || "Card via Stripe"}</Text>
              </View>
              <View style={[s.metaRow, { alignItems: "center" }]}>
                <Text style={s.metaKey}>Status</Text>
                <Text style={s.paid}>PAID</Text>
              </View>
            </View>
          </View>

          {/* The order */}
          <Text style={s.h3}>Your order</Text>
          <View style={s.th}>
            <Text style={[s.thCell, { width: COLS.print }]}>PRINT</Text>
            <Text style={[s.thCell, { width: COLS.size }]}>SIZE</Text>
            <Text style={[s.thCell, s.right, { width: COLS.qty }]}>QTY</Text>
            <Text style={[s.thCell, s.right, { width: COLS.unit }]}>
              UNIT PRICE
            </Text>
            <Text style={[s.thCell, s.right, { width: COLS.amount }]}>
              AMOUNT (GBP)
            </Text>
          </View>
          {order.items.map((item, n) => {
            const size = item.size_id ? sizeById(item.size_id) : null;
            const sizeText = item.size_label
              ? item.paper_name
                ? `${item.size_label} (${item.paper_name})`
                : item.size_label
              : "";
            const sizeSmall = size
              ? sizeCm(size)
              : item.paper_mm
                ? `${Math.round(item.paper_mm[0] / 10)} × ${Math.round(item.paper_mm[1] / 10)} cm`
                : "";
            return (
              <View
                key={`${item.slug ?? item.title}-${item.size_id ?? n}`}
                style={s.tr}
                wrap={false}
              >
                <View style={[s.td, { width: COLS.print }]}>
                  <Text>{item.title}</Text>
                  <Text style={s.small}>
                    {item.details ?? (item.size_id ? PAPER_SHORT : "")}
                  </Text>
                </View>
                <View style={[s.td, { width: COLS.size }]}>
                  <Text>{sizeText}</Text>
                  {sizeSmall ? <Text style={s.small}>{sizeSmall}</Text> : null}
                </View>
                <Text style={[s.td, s.right, { width: COLS.qty }]}>
                  {item.quantity}
                </Text>
                <Text style={[s.td, s.right, { width: COLS.unit }]}>
                  {formatMoney(item.unit_price)}
                </Text>
                <Text style={[s.td, s.right, { width: COLS.amount }]}>
                  {formatMoney(item.amount)}
                </Text>
              </View>
            );
          })}
          <View wrap={false}>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>
                Subtotal ({count}{" "}
                {manual
                  ? count === 1
                    ? "item"
                    : "items"
                  : count === 1
                    ? "print"
                    : "prints"}
                )
              </Text>
              <Text style={s.totalAmount}>{formatMoney(order.subtotal)}</Text>
            </View>
            <View style={s.totalRow}>
              <Text style={s.totalLabel}>{manual ? "Delivery" : `Delivery: ${DELIVERY.label}`}</Text>
              <Text style={s.totalAmount}>{formatMoney(order.delivery)}</Text>
            </View>
            <View style={[s.totalRow, { backgroundColor: CREAM }]}>
              <Text style={[s.totalLabel, { fontWeight: 700 }]}>
                Total paid
              </Text>
              <Text style={[s.totalAmount, { fontWeight: 700 }]}>
                {formatMoney(order.total)}
              </Text>
            </View>

            <View style={s.dueWrap}>
              <View style={s.due}>
                <Text style={s.dueLabel}>AMOUNT PAID</Text>
                <Text style={s.dueAmount}>{formatMoney(order.total)}</Text>
              </View>
            </View>
            <Text style={s.note}>
              No VAT is charged, as the artist is not registered for VAT.
            </Text>
          </View>

          {manual ? null : (
            <View wrap={false}>
              <Text style={s.h3}>Print details and delivery</Text>
              <Text style={s.para}>{INVOICE_PRINT_DETAILS}</Text>
            </View>
          )}

          <View wrap={false}>
            <Text style={s.h3}>Terms</Text>
            {(manual ? INVOICE_TERMS.filter(([head]) => head !== "Payment.") : INVOICE_TERMS).map(([head, body], i) => (
              <View key={head} style={s.term}>
                <Text style={s.termNo}>{i + 1}.</Text>
                <Text style={{ flex: 1 }}>
                  <Text style={{ fontWeight: 700 }}>{head}</Text> {body}
                </Text>
              </View>
            ))}
          </View>

          <View wrap={false}>
            <Text style={s.close}>
              Thank you for your order. If you have any questions about this
              invoice, please contact me at {COMMISSIONS_EMAIL}, or reach out to
              me on TikTok via @{TIKTOK_HANDLE}.
            </Text>
            <View style={s.sig}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={logoSrc} style={s.sigLogo} />
              <View style={s.sigText}>
                <Text style={s.sigName}>HH</Text>
                <Text style={s.sigTag}>
                  Original Fine Art &amp; Commissions
                </Text>
                <Text style={s.sigLinks}>
                  hhartgallery.website | TikTok @{TIKTOK_HANDLE}
                </Text>
              </View>
            </View>
          </View>
        </View>

        <Text
          fixed
          style={s.footer}
          render={({ pageNumber, totalPages }) =>
            `HH Art Gallery  ·  ${COMMISSIONS_EMAIL}  ·  Invoice ${order.invoice_number}  ·  Page ${pageNumber} of ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

/** £45.00 (always with pence on an invoice). */
function formatMoney(pence: number) {
  return `£${(pence / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

export async function renderInvoicePdf(order: Order): Promise<Buffer> {
  registerFonts();
  const image = await getLogo();
  return renderToBuffer(<InvoiceDocument order={order} logo={image} />);
}
