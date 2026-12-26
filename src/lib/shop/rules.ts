/**
 * Checks shared by the basket page (to help the customer) and the server (which is what
 * actually decides). Nothing here touches prices: the server works those out from prints.ts.
 */
import { MAX_BASKET_LINES, MAX_QUANTITY, sizeById, type PrintSize } from "@/content/prints";

export interface BasketLine {
  slug: string;
  sizeId: PrintSize["id"];
  quantity: number;
}

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  postcode: string;
}

export type DetailErrors = Partial<Record<keyof CustomerDetails, string>>;

export const EMPTY_DETAILS: CustomerDetails = { name: "", email: "", phone: "", line1: "", line2: "", city: "", postcode: "" };

const UK_POSTCODE = /^(GIR ?0AA|[A-PR-UWYZ][A-HK-Y]?\d[A-Z\d]? ?\d[ABD-HJLNP-UW-Z]{2})$/i;

/** "sw1a1aa" → "SW1A 1AA"; null if it isn't a UK postcode. */
export function normalisePostcode(raw: string): string | null {
  const compact = raw.toUpperCase().replace(/\s+/g, "");
  if (!UK_POSTCODE.test(compact)) return null;
  return `${compact.slice(0, -3)} ${compact.slice(-3)}`;
}

/** UK numbers, written however people write them: 07700 900123, +44 7700 900123, (020) 7946 0000. */
export function normalisePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (!/^[+\d][\d\s()-]*$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  const national = digits.startsWith("44") ? `0${digits.slice(2)}` : digits;
  if (!/^0\d{9,10}$/.test(national)) return null;
  return trimmed.replace(/\s+/g, " ");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Tidies the details and lists what still needs fixing. */
export function checkDetails(input: Partial<CustomerDetails>): { details: CustomerDetails; errors: DetailErrors } {
  const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const d: CustomerDetails = {
    name: clean(input.name, 100),
    email: clean(input.email, 200).toLowerCase(),
    phone: clean(input.phone, 30),
    line1: clean(input.line1, 120),
    line2: clean(input.line2, 120),
    city: clean(input.city, 80),
    postcode: clean(input.postcode, 10),
  };
  const errors: DetailErrors = {};
  if (d.name.length < 2) errors.name = "Please enter your full name.";
  if (!EMAIL.test(d.email)) errors.email = "Please check your email address; your invoice goes there.";
  const phone = normalisePhone(d.phone);
  if (phone === null) errors.phone = "That doesn't look like a UK phone number. You can leave it blank.";
  else d.phone = phone;
  if (d.line1.length < 3) errors.line1 = "Please enter the first line of your address.";
  if (d.city.length < 2) errors.city = "Please enter your town or city.";
  const postcode = normalisePostcode(d.postcode);
  if (!postcode) errors.postcode = "Please enter a UK postcode, like SW1A 1AA.";
  else d.postcode = postcode;
  return { details: d, errors };
}

/** Drops anything malformed, joins repeats of the same print and size, and caps quantities. */
export function tidyBasket(input: unknown): BasketLine[] {
  if (!Array.isArray(input)) return [];
  const merged = new Map<string, BasketLine>();
  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const { slug, sizeId, quantity } = raw as Record<string, unknown>;
    if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug)) continue;
    if (typeof sizeId !== "string" || !sizeById(sizeId)) continue;
    const q = typeof quantity === "number" && Number.isFinite(quantity) ? Math.floor(quantity) : 0;
    if (q < 1) continue;
    const key = `${slug}|${sizeId}`;
    const line = merged.get(key) ?? { slug, sizeId: sizeId as PrintSize["id"], quantity: 0 };
    line.quantity = Math.min(MAX_QUANTITY, line.quantity + q);
    merged.set(key, line);
  }
  return [...merged.values()].slice(0, MAX_BASKET_LINES);
}
