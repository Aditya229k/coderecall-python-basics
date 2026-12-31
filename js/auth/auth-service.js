/* Supabase Auth: simple email + password login only.
   Sessions persist in the browser so a returning learner stays signed in. */

import { getSupabase } from "../lib/supabase-client.js";
import { isSupabaseConfigured } from "../config.js";
import { upsertProfile } from "../db/profile-store.js";

let currentUser = null;
let currentSession = null;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => {
    try { fn(currentUser); } catch (err) { console.warn(err); }
  });
}

export function isAuthConfigured() {
  return isSupabaseConfigured();
}

export function getUser() {
  return currentUser;
}

export function isLoggedIn() {
  return Boolean(currentUser);
}

export function onAuthChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function displayName(user = currentUser) {
  if (!user) return "";
  const meta = user.user_metadata || {};
  return meta.full_name || meta.name || user.email || "Learner";
}

function siteUrl() {
  return `${location.origin}${location.pathname}`;
}

function friendlyError(error) {
  const message = (error && error.message) || "Something went wrong. Please try again.";
  if (/not configured|Invalid API/i.test(message)) {
    return "Login is not connected yet. Add your Supabase URL and anon key in js/config.js.";
  }
  if (/Invalid login credentials/i.test(message)) {
    return "Wrong email or password. Check both and try again, or create an account first.";
  }
  if (/User already registered|already been registered/i.test(message)) {
    return "This email already has an account. Please log in instead.";
  }
  if (/Password should be at least/i.test(message)) {
    return "Password is too short. Use at least 6 characters.";
  }
  if (/Email not confirmed/i.test(message)) {
    return "Please confirm your email first, then log in.";
  }
  if (/rate limit|once every/i.test(message)) {
    return "Too many tries. Please wait a minute and try again.";
  }
  return message;
}

async function setSession(session) {
  currentSession = session || null;
  currentUser = session && session.user ? session.user : null;
  if (currentUser) await upsertProfile(currentUser);
  notify();
}

export async function initAuth() {
  const supabase = await getSupabase();
  if (!supabase) {
    currentUser = null;
    currentSession = null;
    return null;
  }

  const { data } = await supabase.auth.getSession();
  await setSession(data.session);

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "INITIAL_SESSION") return;
    await setSession(session);
  });

  return currentUser;
}

async function requireSupabase() {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Login is not connected yet. Add your Supabase keys in js/config.js.");
  return supabase;
}

export async function signUpWithPassword(email, password, fullName) {
  const supabase = await requireSupabase();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: fullName ? { full_name: fullName } : {} },
  });
  if (error) throw new Error(friendlyError(error));
  // With "Confirm email" off in Supabase, signUp returns a session and the
  // learner is signed in immediately. If it is on, data.session is null.
  if (data.session) await setSession(data.session);
  return { user: data.user, needsEmailConfirmation: !data.session };
}

export async function signInWithPassword(email, password) {
  const supabase = await requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendlyError(error));
  await setSession(data.session);
  return data.user;
}

export async function sendPasswordReset(email) {
  const supabase = await requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: siteUrl(),
  });
  if (error) throw new Error(friendlyError(error));
}

export async function updatePassword(newPassword) {
  const supabase = await requireSupabase();
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(friendlyError(error));
}

export async function signOut() {
  const supabase = await getSupabase();
  if (supabase) await supabase.auth.signOut();
  await setSession(null);
}

export function rememberReturnHash() {
  const hash = location.hash || "#/";
  if (!hash.startsWith("#/signup") && !hash.startsWith("#/login") && !hash.startsWith("#/account")) {
    sessionStorage.setItem("coderecall-return-hash", hash);
  }
}

export function consumeReturnHash() {
  const hash = sessionStorage.getItem("coderecall-return-hash") || "#/";
  sessionStorage.removeItem("coderecall-return-hash");
  return hash;
}
