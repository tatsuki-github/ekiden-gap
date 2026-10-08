import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const SUPABASE_SCHEMA = "ekiden";

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  db: { schema: SUPABASE_SCHEMA },
  // This app uses anonymous access. Never reuse INBOX's Auth session.
  auth: {
    storageKey: "ekiden-gap-auth",
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
