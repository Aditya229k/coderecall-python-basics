/* Profile rows in PostgreSQL, keyed by the Supabase Auth user id. */

import { getSupabase } from "../lib/supabase-client.js";

export async function upsertProfile(user) {
  const supabase = await getSupabase();
  if (!supabase || !user) return;
  const meta = user.user_metadata || {};
  const { error } = await supabase.from("profiles").upsert({
    id: user.id,
    email: user.email || null,
    full_name: meta.full_name || meta.name || null,
    avatar_url: meta.avatar_url || meta.picture || null,
    updated_at: new Date().toISOString(),
  });
  if (error) console.warn("Could not save profile:", error.message);
}

export async function loadProfile(userId) {
  const supabase = await getSupabase();
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, avatar_url")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.warn("Could not load profile:", error.message);
    return null;
  }
  return data;
}
