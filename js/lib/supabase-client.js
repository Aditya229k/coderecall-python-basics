/* Shared Supabase browser client. Loaded only when keys are present,
   so the reading experience still works before Auth is connected. */

import { SUPABASE_CONFIG, isSupabaseConfigured } from "../config.js";

let client = null;
let loading = null;

export async function getSupabase() {
  if (!isSupabaseConfigured()) return null;
  if (client) return client;
  if (!loading) {
    loading = import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm")
      .then(({ createClient }) => {
        client = createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return client;
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}
