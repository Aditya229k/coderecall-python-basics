#!/usr/bin/env node
/* Generate js/config.js at deploy/build time from environment variables.
 *
 * Why: js/config.js is gitignored (real Supabase values live only on the
 * developer's PC), but the app imports it — a plain deploy of the repo
 * would break with a missing module. On Vercel this script runs as the
 * build command and writes js/config.js from env vars:
 *
 *   SUPABASE_URL        (or NEXT_PUBLIC_SUPABASE_URL)
 *   SUPABASE_ANON_KEY   (or SUPABASE_PUBLISHABLE_KEY,
 *                        NEXT_PUBLIC_SUPABASE_ANON_KEY,
 *                        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
 *
 * The anon/publishable key is safe to ship to the browser (Row Level
 * Security protects the data). NEVER put the service-role/secret key in
 * these variables.
 *
 * Behaviour:
 * - Env vars present  -> write js/config.js from them (values never logged).
 * - Env vars missing  -> if js/config.js already exists (local dev), leave
 *   it untouched; otherwise write the placeholder config so the site still
 *   loads and login shows the "not connected yet" message. Prints a clear
 *   warning and exits 0 — a missing env var must never fail the deploy.
 *
 * Usage: node scripts/generate-config.mjs [output-path]
 * The optional output path exists for tests; Vercel uses the default.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = process.argv[2]
  ? resolve(process.argv[2])
  : join(ROOT, "js", "config.js");

const URL_VARS = ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"];
const KEY_VARS = [
  "SUPABASE_ANON_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
];

function firstEnv(names) {
  for (const name of names) {
    const value = (process.env[name] || "").trim();
    if (value) return { name, value };
  }
  return null;
}

function configSource(url, anonKey) {
  // JSON.stringify safely quotes/escapes the values into the module.
  return `/* Generated at build time by scripts/generate-config.mjs — do not commit.
   Values come from environment variables (see README "Deploy on Vercel"). */

export const SUPABASE_CONFIG = {
  url: ${JSON.stringify(url)},
  anonKey: ${JSON.stringify(anonKey)},
};

export function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_CONFIG.url &&
    SUPABASE_CONFIG.anonKey &&
    !SUPABASE_CONFIG.url.includes("YOUR_PROJECT") &&
    !SUPABASE_CONFIG.anonKey.includes("YOUR_SUPABASE")
  );
}
`;
}

const urlEnv = firstEnv(URL_VARS);
const keyEnv = firstEnv(KEY_VARS);

let urlOk = false;
if (urlEnv) {
  try {
    const parsed = new URL(urlEnv.value);
    urlOk = parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsed.hostname));
  } catch {
    urlOk = false;
  }
}

if (urlEnv && keyEnv && urlOk) {
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, configSource(urlEnv.value, keyEnv.value), "utf8");
  // Variable NAMES only — never log the values.
  console.log(
    `generate-config: wrote js/config.js from ${urlEnv.name} + ${keyEnv.name}.`);
} else {
  const missing = [];
  if (!urlEnv) missing.push("SUPABASE_URL");
  else if (!urlOk) missing.push("SUPABASE_URL (not a valid https URL)");
  if (!keyEnv) missing.push("SUPABASE_ANON_KEY");
  console.warn(
    "generate-config: WARNING — missing/invalid env var(s): " +
    missing.join(", ") + ".");
  if (existsSync(OUTPUT)) {
    console.warn(
      "generate-config: existing js/config.js left untouched " +
      "(local development config preserved).");
  } else {
    mkdirSync(dirname(OUTPUT), { recursive: true });
    writeFileSync(
      OUTPUT,
      configSource(
        "https://YOUR_PROJECT.supabase.co",
        "YOUR_SUPABASE_PUBLISHABLE_KEY"),
      "utf8");
    console.warn(
      "generate-config: wrote PLACEHOLDER js/config.js so the site loads; " +
      "login will show 'not connected yet'. Add SUPABASE_URL and " +
      "SUPABASE_ANON_KEY in Vercel > Project > Settings > Environment " +
      "Variables, then redeploy.");
  }
}
// Exit 0 in every env-missing case: never fail the deploy for this.
