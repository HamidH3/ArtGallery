import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "../config";

/**
 * Supabase with the project's secret key. It bypasses row-level security, so it lives only
 * on the server (this file can't be imported by browser code) and is used only to file
 * commission requests that visitors send. Set SUPABASE_SECRET_KEY in Vercel as a Secret.
 */
const key = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

export const isSecretKeyConfigured = Boolean(SUPABASE_URL && key);

let client: SupabaseClient | null = null;

export function getSecretClient(): SupabaseClient {
  if (!isSecretKeyConfigured) throw new Error("SUPABASE_SECRET_KEY is not set.");
  client ??= createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}
