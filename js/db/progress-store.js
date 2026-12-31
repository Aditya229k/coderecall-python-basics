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

function fromRow(row) {
  if (!row) return emptyProgress();
  return {
    solved: row.solved || {},
    attempts: row.attempts || {},
    drafts: row.drafts || {},
    hintsUsed: row.hints_used || {},
  };
}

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

export function saveUserProgress(userId, progress) {
  if (!userId) return Promise.resolve();
  clearTimeout(saveTimer);
  return new Promise((resolve) => {
    saveTimer = setTimeout(async () => {
      const supabase = await getSupabase();
      if (!supabase) {
        resolve();
        return;
      }
      const { error } = await supabase.from("user_progress").upsert({
        user_id: userId,
        solved: progress.solved || {},
        attempts: progress.attempts || {},
        drafts: progress.drafts || {},
        hints_used: progress.hintsUsed || {},
        updated_at: new Date().toISOString(),
      });
      if (error) console.warn("Could not save progress:", error.message);
      resolve();
    }, 1200);
  });
}

export async function saveUserProgressNow(userId, progress) {
  const supabase = await getSupabase();
  if (!supabase || !userId) return;
  clearTimeout(saveTimer);
  const { error } = await supabase.from("user_progress").upsert({
    user_id: userId,
    solved: progress.solved || {},
    attempts: progress.attempts || {},
    drafts: progress.drafts || {},
    hints_used: progress.hintsUsed || {},
    updated_at: new Date().toISOString(),
  });
  if (error) console.warn("Could not save progress:", error.message);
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
