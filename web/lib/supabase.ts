import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  throw new Error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in web/.env.local",
  );
}

/**
 * Browser client. The session is kept in localStorage and refreshed automatically.
 * Row-level security means every query only ever sees the signed-in user's rows.
 */
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Query builder scoped to Ferb's schema: ferb().from("items").select("*") */
export function ferb() {
  return supabase.schema("ferb");
}
