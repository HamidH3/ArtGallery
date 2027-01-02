import "server-only";
import { isSupabaseConfigured } from "./config";
import { type Note, NOTE_COLUMNS } from "./notes";
import { defaultSettings } from "./preview-data";
import { createSessionClient } from "./supabase/server";
import type { Order } from "./shop/orders";
import type { AboutSection, Artwork, Commission, SiteSettings } from "./types";

export type AdminState =
  | { status: "unconfigured" }
  | { status: "unavailable" }
  | { status: "signed-out" }
  | { status: "not-admin"; email: string | null }
  | { status: "admin"; email: string | null; userId: string };

/** Who is looking at the dashboard. Reads the session cookie, so call it inside a Suspense boundary. */
export async function getAdminState(): Promise<AdminState> {
  if (!isSupabaseConfigured) return { status: "unconfigured" };
  // Never leave the dashboard waiting on a slow connection to Supabase.
  return Promise.race([
    checkAdmin(),
    new Promise<AdminState>((resolve) => setTimeout(() => resolve({ status: "unavailable" }), 8000)),
  ]);
}

async function checkAdmin(): Promise<AdminState> {
  try {
    const supabase = await createSessionClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return { status: "signed-out" };
    const email = typeof claims.email === "string" ? claims.email : null;
    const { data: isAdmin, error } = await supabase.rpc("is_admin");
    if (error) return { status: "unavailable" };
    return isAdmin ? { status: "admin", email, userId: claims.sub } : { status: "not-admin", email };
  } catch {
    return { status: "unavailable" };
  }
}

/** Every artwork, including unpublished ones (RLS allows this for admins only). */
export async function getAllArtworks(): Promise<Artwork[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase
    .from("artworks")
    .select("*")
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load the collection: ${error.message}`);
  return (data ?? []) as Artwork[];
}

export async function getArtworkById(id: string): Promise<Artwork | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createSessionClient();
  const { data } = await supabase.from("artworks").select("*").eq("id", id).maybeSingle();
  return (data as Artwork | null) ?? null;
}

export async function getSettingsForEdit(): Promise<SiteSettings> {
  const supabase = await createSessionClient();
  const { data } = await supabase.from("site_settings").select("*").eq("id", 1).maybeSingle();
  return { ...defaultSettings, ...((data ?? {}) as Partial<SiteSettings>) };
}

export async function getAboutForEdit(): Promise<AboutSection[]> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.from("about_sections").select("*").order("display_order", { ascending: true });
  if (error) throw new Error(`Could not load the About page: ${error.message}`);
  return (data ?? []) as AboutSection[];
}

/** Commission requests, newest first, with an hour-long link to each reference photo. */
export async function getCommissions(): Promise<{ commissions: Commission[]; missingTable: boolean }> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.from("commissions").select("*").order("created_at", { ascending: false }).limit(500);
  if (error) {
    if (/commissions/.test(error.message) && /(does not exist|schema cache|Could not find)/i.test(error.message)) return { commissions: [], missingTable: true };
    throw new Error(`Could not load commission requests: ${error.message}`);
  }
  const rows = (data ?? []) as Commission[];
  const paths = rows.flatMap((r) => r.photo_paths ?? []);
  if (paths.length) {
    const { data: signed } = await supabase.storage.from("commission-photos").createSignedUrls(paths, 3600);
    const byPath = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
    for (const r of rows) r.photo_urls = (r.photo_paths ?? []).map((p) => byPath.get(p)).filter((u): u is string => !!u);
  }
  return { commissions: rows, missingTable: false };
}

/** Your private notes, with their contents, so opening one is instant. */
export async function getNotes(): Promise<{ notes: Note[]; missingTable: boolean }> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.from("notes").select(NOTE_COLUMNS).order("updated_at", { ascending: false }).limit(2000);
  if (error) {
    if (/notes/.test(error.message) && /(does not exist|schema cache|Could not find)/i.test(error.message)) return { notes: [], missingTable: true };
    throw new Error(`Could not load your notes: ${error.message}`);
  }
  return { notes: (data ?? []) as Note[], missingTable: false };
}

/** Print orders, newest first. Unpaid ones are checkouts that were started but never paid. */
export async function getOrders(): Promise<{ orders: Order[]; missingTable: boolean }> {
  const supabase = await createSessionClient();
  const { data, error } = await supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(500);
  if (error) {
    if (/orders/.test(error.message) && /(does not exist|schema cache|Could not find)/i.test(error.message)) return { orders: [], missingTable: true };
    throw new Error(`Could not load orders: ${error.message}`);
  }
  return { orders: (data ?? []) as Order[], missingTable: false };
}

export interface Customer {
  /** Lower-case email address: one customer per address. */
  key: string;
  /** 1 for the first person who ever bought, 2 for the next, … */
  number: number;
  name: string;
  email: string;
  phone: string | null;
  address: string[];
  orders: Order[];
  orderCount: number;
  itemCount: number;
  spent: number;
  firstOrderAt: string;
  lastOrderAt: string;
  latestInvoice: string | null;
}

const orderDate = (o: Order) => o.paid_at ?? o.created_at;

/** Everyone who has paid for an order, built from the orders table (website and past orders). */
export async function getCustomers(): Promise<{ customers: Customer[]; missingTable: boolean }> {
  const { orders, missingTable } = await getOrders();
  const byEmail = new Map<string, Order[]>();
  for (const o of orders) {
    if (o.status !== "paid") continue;
    const key = o.email.trim().toLowerCase();
    byEmail.set(key, [...(byEmail.get(key) ?? []), o]);
  }

  const customers: Customer[] = [...byEmail].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => orderDate(b).localeCompare(orderDate(a)));
    const latest = sorted[0];
    return {
      key,
      number: 0,
      name: latest.customer_name,
      email: latest.email,
      phone: sorted.find((o) => o.phone)?.phone ?? null,
      address: [latest.address_line1, latest.address_line2, [latest.city, latest.postcode].filter(Boolean).join(" ")].filter(
        (l): l is string => Boolean(l && l.trim()),
      ),
      orders: sorted,
      orderCount: sorted.length,
      itemCount: sorted.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0),
      spent: sorted.reduce((n, o) => n + o.total, 0),
      firstOrderAt: orderDate(sorted[sorted.length - 1]),
      lastOrderAt: orderDate(latest),
      latestInvoice: latest.invoice_number,
    };
  });

  // Customer numbers follow the date of each person's first order.
  [...customers].sort((a, b) => a.firstOrderAt.localeCompare(b.firstOrderAt)).forEach((c, i) => (c.number = i + 1));
  customers.sort((a, b) => b.lastOrderAt.localeCompare(a.lastOrderAt));
  return { customers, missingTable };
}
