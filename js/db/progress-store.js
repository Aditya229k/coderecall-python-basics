/* Practice progress and submissions stored in PostgreSQL. */

import { getSupabase } from "../lib/supabase-client.js";

const EMPTY = { solved: {}, attempts: {}, drafts: {}, hintsUsed: {} };

export function emptyProgress() {
  return { solved: {}, attempts: {}, drafts: {}, hintsUsed: {} };
}

export function hasAnyProgress(progress) {
  if (!progress) return false;
  return ["solved", "attempts", "drafts", "hintsUsed"].some(
    (key) => progress[key] && Object.keys(progress[key]).length > 0
  );
}

// Merge progress from several sources (remote account, this browser's
// per-user copy, guest copy). Solved/hints/attempts keep the best value,
// drafts prefer the first source that has one (remote first), so guest
// work is not lost when signing up and remote wins conflicts.
export function mergeProgress(...sources) {
  const merged = emptyProgress();
  for (const src of sources) {
    if (!src) continue;
    for (const [id, v] of Object.entries(src.solved || {})) {
      if (v) merged.solved[id] = true;
    }
    for (const key of ["attempts", "hintsUsed"]) {
      for (const [id, v] of Object.entries(src[key] || {})) {
        merged[key][id] = Math.max(merged[key][id] || 0, Number(v) || 0);
      }
    }
  }
  for (const src of [...sources].reverse()) {
    if (!src) continue;
    for (const [id, v] of Object.entries(src.drafts || {})) {
      if (typeof v === "string") merged.drafts[id] = v;
    }
  }
  return merged;
}

function fromRow(row) {
  if (!row) return emptyProgress();
  return {
    solved: row.solved || {},
    attempts: row.attempts || {},
    drafts: row.drafts || {},
    hintsUsed: row.hints_used || {},
  };
}

// Returns the remote progress, empty progress when the account has no row
// yet, or null when the load FAILED (missing table, RLS, offline). Callers
// must treat null as "remote unknown": never save over it until a load
// succeeds, or a fresh origin would erase progress saved elsewhere.
export async function loadUserProgress(userId) {
  const supabase = await getSupabase();
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from("user_progress")
    .select("solved, attempts, drafts, hints_used")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    console.warn("Could not load progress:", error.message);
    return null;
  }
  return data ? fromRow(data) : emptyProgress();
}

let saveTimer = null;
let saveResolve = null;

// Both save helpers resolve true on success, false on failure, so the UI
// can tell the learner instead of silently losing online progress.
export function saveUserProgress(userId, progress) {
  if (!userId) return Promise.resolve(true);
  clearTimeout(saveTimer);
  if (saveResolve) saveResolve(true); // superseded save: never leave awaiters hanging
  return new Promise((resolve) => {
    saveResolve = resolve;
    saveTimer = setTimeout(async () => {
      const ok = await saveUserProgressNow(userId, progress);
      if (saveResolve === resolve) saveResolve = null;
      resolve(ok);
    }, 1200);
  });
}

export async function saveUserProgressNow(userId, progress) {
  const supabase = await getSupabase();
  if (!supabase || !userId) return false;
  clearTimeout(saveTimer);
  if (saveResolve) { saveResolve(true); saveResolve = null; }
  const { error } = await supabase.from("user_progress").upsert({
    user_id: userId,
    solved: progress.solved || {},
    attempts: progress.attempts || {},
    drafts: progress.drafts || {},
    hints_used: progress.hintsUsed || {},
    updated_at: new Date().toISOString(),
  });
  if (error) {
    console.warn("Could not save progress:", error.message);
    return false;
  }
  return true;
}

export async function recordSubmission({ userId, questionId, code, passed, testsPassed, testsTotal }) {
  const supabase = await getSupabase();
  if (!supabase || !userId) return;
  const { error } = await supabase.from("submissions").insert({
    user_id: userId,
    question_id: questionId,
    code: code || "",
    passed: Boolean(passed),
    tests_passed: testsPassed || 0,
    tests_total: testsTotal || 0,
  });
  if (error) console.warn("Could not save submission:", error.message);
}

export { EMPTY };
