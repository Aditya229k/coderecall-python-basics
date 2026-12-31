/* Supabase Auth: simple login with Google or Gmail OTP only.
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
  if (/Email.*not confirmed|otp/i.test(message) && /expired|invalid/i.test(message)) {
    return "That code is invalid or expired. Request a new one.";
  }
  if (/rate limit|once every/i.test(message)) {
    return "Please wait a minute before requesting another code.";
  }
  if (/Signups not allowed|User not found|shouldCreateUser/i.test(message)) {
    return "No account found for that Gmail. Please sign up first.";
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

export async function signInWithGoogle() {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Login is not connected yet. Add your Supabase keys in js/config.js.");
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: siteUrl(),
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) throw new Error(friendlyError(error));
}

export async function sendEmailOtp(email, { createUser }) {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Login is not connected yet. Add your Supabase keys in js/config.js.");
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      // Code-only login: the Supabase email templates must contain
      // {{ .Token }} and no {{ .ConfirmationURL }} link.
      shouldCreateUser: createUser,
    },
  });
  if (error) throw new Error(friendlyError(error));
}

export async function verifyEmailOtp(email, token) {
  const supabase = await getSupabase();
  if (!supabase) throw new Error("Login is not connected yet. Add your Supabase keys in js/config.js.");
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: "email",
  });
  if (error) throw new Error(friendlyError(error));
  await setSession(data.session);
  return data.user;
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
