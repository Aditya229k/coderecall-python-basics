/* CodeRecall — Python Basics
   Plain HTML/CSS/JS, no build step. Run with: python -m http.server 8000
   Python code runs in the browser via Pyodide (pyodide-worker.js).
   Auth and saved progress use Supabase (see js/ and supabase/). */

"use strict";

import {
  consumeReturnHash,
  getUser,
  initAuth,
  isLoggedIn,
  onAuthChange,
  rememberReturnHash,
} from "./js/auth/auth-service.js";
import {
  authGateHtml,
  renderAccountPage,
  renderAuthPage,
  renderResetPasswordPage,
  updateAuthHeader,
} from "./js/auth/auth-ui.js";
import {
  emptyProgress,
  hasAnyProgress,
  loadUserProgress,
  mergeProgress,
  recordSubmission,
  saveUserProgress,
  saveUserProgressNow,
} from "./js/db/progress-store.js";

/* ---------------- State ---------------- */
const STORAGE_KEY = "coderecall-progress-v1";
let curriculum = null;
let progress = emptyProgress();

function storageKey() {
  const user = getUser();
  return user ? `${STORAGE_KEY}:${user.id}` : STORAGE_KEY;
}

function readStoredProgress(key) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      // Sanitize shapes too, not just JSON syntax: a wrong-shaped value
      // (e.g. drafts as a string) must not crash typing in strict mode.
      const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
      const solved = {}, attempts = {}, drafts = {}, hintsUsed = {};
      for (const [id, v] of Object.entries(obj(parsed.solved))) if (v) solved[id] = true;
      for (const [id, v] of Object.entries(obj(parsed.attempts))) {
        const n = Number(v); if (Number.isFinite(n) && n > 0) attempts[id] = n;
      }
      for (const [id, v] of Object.entries(obj(parsed.drafts))) {
        if (typeof v === "string") drafts[id] = v;
      }
      for (const [id, v] of Object.entries(obj(parsed.hintsUsed))) {
        const n = Number(v); if (Number.isFinite(n) && n > 0) hintsUsed[id] = n;
      }
      return { solved, attempts, drafts, hintsUsed };
    }
  } catch (e) { /* corrupted storage -> start fresh */ }
  return emptyProgress();
}

function loadProgress() {
  return readStoredProgress(storageKey());
}

/* Online-sync state. remoteUnknown = the account row could not be loaded
   (missing table, RLS, offline), so saving now could erase progress made
   on another device/origin. While it is set we keep progress locally,
   show a notice, and retry the load before any online save. */
let remoteUnknown = false;
let syncRetryTimer = null;

function setSyncNotice(message) {
  const el = document.getElementById("sync-status");
  if (el) el.textContent = message || "";
}

function scheduleSyncRetry() {
  if (syncRetryTimer) return;
  syncRetryTimer = setTimeout(() => {
    syncRetryTimer = null;
    retryProgressSync();
  }, 15000);
}

async function retryProgressSync() {
  const user = getUser();
  if (!user) return;
  if (remoteUnknown) {
    await hydrateProgressForSession();
    updateHeader();
    return;
  }
  const ok = await saveUserProgressNow(user.id, progress);
  if (ok) setSyncNotice("");
  else scheduleSyncRetry();
}

function saveProgress() {
  localStorage.setItem(storageKey(), JSON.stringify(progress));
  const user = getUser();
  if (!user) return;
  if (remoteUnknown) {
    // Do not overwrite an unread remote row; retry loading it first.
    setSyncNotice("Progress could not be saved online — will retry.");
    scheduleSyncRetry();
    return;
  }
  saveUserProgress(user.id, progress).then((ok) => {
    if (ok) {
      setSyncNotice("");
    } else {
      setSyncNotice("Progress could not be saved online — will retry.");
      scheduleSyncRetry();
    }
  });
}

// Solved progress is flushed immediately instead of waiting for the
// debounce, so closing the tab right after a solve cannot lose it.
async function flushProgressNow() {
  const user = getUser();
  if (!user || remoteUnknown) return;
  const ok = await saveUserProgressNow(user.id, progress);
  if (ok) setSyncNotice("");
  else {
    setSyncNotice("Progress could not be saved online — will retry.");
    scheduleSyncRetry();
  }
}

async function hydrateProgressForSession() {
  const user = getUser();
  if (!user) {
    remoteUnknown = false;
    setSyncNotice("");
    progress = readStoredProgress(STORAGE_KEY);
    return;
  }
  const remote = await loadUserProgress(user.id);
  const localUser = readStoredProgress(`${STORAGE_KEY}:${user.id}`);
  const guest = readStoredProgress(STORAGE_KEY);
  if (remote === null) {
    // Load failed: keep local copies, never save over the unread row.
    remoteUnknown = true;
    progress = mergeProgress(progress, localUser, guest);
    localStorage.setItem(`${STORAGE_KEY}:${user.id}`, JSON.stringify(progress));
    setSyncNotice("Saved progress could not be loaded — will retry.");
    scheduleSyncRetry();
    return;
  }
  remoteUnknown = false;
  progress = mergeProgress(progress, remote, localUser, guest);
  localStorage.setItem(`${STORAGE_KEY}:${user.id}`, JSON.stringify(progress));
  if (hasAnyProgress(progress)) {
    const ok = await saveUserProgressNow(user.id, progress);
    if (ok) setSyncNotice("");
    else {
      setSyncNotice("Progress could not be saved online — will retry.");
      scheduleSyncRetry();
    }
  } else {
    setSyncNotice("");
  }
}

function requirePracticeLogin() {
  if (isLoggedIn()) return true;
  rememberReturnHash();
  return false;
}

/* ---------------- Helpers ---------------- */
const $app = document.getElementById("app");
const $engine = document.getElementById("engine-status");
const $overall = document.getElementById("overall-progress");

function esc(text) {
  return String(text ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function normalize(text) {
  const lines = String(text ?? "").replaceAll("\r\n", "\n").split("\n")
    .map((l) => l.replace(/\s+$/, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

function playableTopics() {
  return curriculum.topics.filter((t) => t.status === "playable");
}
function allQuestions() {
  return playableTopics().flatMap((t) => t.questions);
}
function findTopic(id) {
  return curriculum.topics.find((t) => t.id === id);
}
function findQuestion(id) {
  for (const topic of curriculum.topics) {
    const q = topic.questions.find((item) => item.id === id);
    if (q) return { topic, question: q };
  }
  return null;
}
function topicSolved(topic) {
  return topic.questions.filter((q) => progress.solved[q.id]).length;
}
function topicConfidence(topic) {
  if (!topic.questions.length) return 0;
  return Math.round((topicSolved(topic) / topic.questions.length) * 100);
}
function updateHeader() {
  const total = allQuestions().length;
  const solved = allQuestions().filter((q) => progress.solved[q.id]).length;
  $overall.textContent = total ? `${solved}/${total} solved` : "";
  updateAuthHeader();
}

/* ---------------- Pyodide worker ---------------- */
const RUN_TIMEOUT_MS = 8000;
const LOAD_TIMEOUT_MS = 60000;
const AUTO_RETRY_DELAY_MS = 2000;
// Bump when pyodide-worker.js changes, so browsers do not keep running an
// old cached worker after an update.
const WORKER_VERSION = "2027-01-01-3";
const IS_FILE_PROTOCOL = typeof location !== "undefined" && location.protocol === "file:";
const FILE_PROTOCOL_MESSAGE =
  "Python engine cannot load from a file (file://). Start the local server " +
  "(python -m http.server 8000) and open http://localhost:8000 instead.";
let worker = null;
let workerGen = 0; // bumped whenever a worker is replaced/killed
let engineState = "idle"; // idle | loading | ready | error
let engineError = "";
let autoRetryUsed = false;
let autoRetryTimer = null;
let runSeq = 0;
const pendingRuns = new Map();
let readyWaiters = [];

function setEngineStatus(text, cls) {
  $engine.textContent = text;
  $engine.className = "engine-status" + (cls ? " " + cls : "");
}

function syncRetryButton() {
  const btn = document.getElementById("retry-engine");
  if (btn) btn.style.display = engineState === "error" ? "" : "none";
}

function startWorker() {
  if (IS_FILE_PROTOCOL) {
    failEngine(FILE_PROTOCOL_MESSAGE);
    return;
  }
  const gen = ++workerGen;
  const w = new Worker(
    new URL(`./pyodide-worker.js?v=${WORKER_VERSION}`, import.meta.url));
  worker = w;
  engineState = "loading";
  engineError = "";
  setEngineStatus("Python engine: loading… (first time takes a few seconds)");
  syncRetryButton();

  const isCurrent = () => gen === workerGen && worker === w;
  const loadTimer = setTimeout(() => {
    if (isCurrent() && engineState === "loading") {
      failEngine("Python engine took too long to load. Check your internet connection and press Retry.");
    }
  }, LOAD_TIMEOUT_MS);

  w.onmessage = (event) => {
    if (!isCurrent()) return; // stale message from a replaced worker
    const msg = event.data;
    if (msg.type === "ready") {
      clearTimeout(loadTimer);
      engineState = "ready";
      autoRetryUsed = false;
      setEngineStatus("Python engine: ready ✓", "ready");
      syncRetryButton();
      readyWaiters.forEach((waiter) => waiter.resolve());
      readyWaiters = [];
    } else if (msg.type === "load-error") {
      clearTimeout(loadTimer);
      failEngine(msg.error);
    } else if (msg.type === "result") {
      const pending = pendingRuns.get(msg.id);
      if (pending) {
        pendingRuns.delete(msg.id);
        clearTimeout(pending.timer);
        pending.resolve({ stdout: msg.stdout, error: msg.error });
      }
    }
  };
  w.onerror = (event) => {
    if (!isCurrent()) return;
    clearTimeout(loadTimer);
    const detail = event && event.message ? ` (${event.message})` : "";
    failEngine("Python engine could not load. Check your internet connection and press Retry." + detail);
  };
  w.postMessage({ type: "init" });
}

function failEngine(message) {
  // Kill the failed worker so it cannot send stale messages or hold the
  // half-loaded engine; the next attempt starts from a clean worker
  // (which itself tries the fallback CDN).
  if (worker) worker.terminate();
  worker = null;
  workerGen += 1;
  engineState = "error";
  engineError = message || "Python engine could not load.";
  // Header stays short: show only the last meaningful line of the error
  // (full detail in the tooltip), so a long traceback cannot break the topbar.
  const lines = engineError.split("\n").map((l) => l.trim()).filter(Boolean);
  let detail = lines.length ? lines[lines.length - 1] : engineError;
  if (detail.length > 140) detail = detail.slice(0, 140) + "…";
  $engine.title = engineError;
  setEngineStatus(
    IS_FILE_PROTOCOL
      ? "Python engine: open http://localhost:8000 — it cannot load from file://"
      : `Python engine: failed to load — check internet, then press "Retry Python engine" on a question page. ${detail}`,
    "error");
  syncRetryButton(); // visible immediately if already on a question page
  readyWaiters.forEach((waiter) => waiter.reject(new Error(engineError)));
  readyWaiters = [];
  for (const [id, pending] of pendingRuns) {
    clearTimeout(pending.timer);
    pending.resolve({ stdout: "", error: engineError });
    pendingRuns.delete(id);
  }
  // One automatic retry with a fresh worker (covers a transient CDN/network
  // blip during background preload). After that, manual Retry only — no loop.
  if (!IS_FILE_PROTOCOL && !autoRetryUsed) {
    autoRetryUsed = true;
    clearTimeout(autoRetryTimer);
    autoRetryTimer = setTimeout(() => {
      if (engineState === "error") startWorker();
    }, AUTO_RETRY_DELAY_MS);
  }
}

function ensureEngine(options = {}) {
  if (engineState === "ready") return Promise.resolve();
  // Background warm-up (roadmap/question open) must not retry a failed
  // engine on every navigation; only Run/Submit/Retry may retry from error.
  if (engineState === "idle" || (engineState === "error" && options.retry)) startWorker();
  if (engineState === "error") return Promise.reject(new Error(engineError));
  return new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }));
}

function warmEngineWhenIdle() {
  const warm = () => ensureEngine().catch(() => {});
  if ("requestIdleCallback" in window) requestIdleCallback(warm, { timeout: 2500 });
  else setTimeout(warm, 1200);
}

async function runPython(code, stdin) {
  await ensureEngine({ retry: true });
  const id = ++runSeq;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      // Infinite loop protection: kill the worker and start a fresh one.
      pendingRuns.delete(id);
      // Other runs waiting on this worker (e.g. started after navigating
      // to another question) must not hang until their own timeout.
      for (const [otherId, other] of pendingRuns) {
        clearTimeout(other.timer);
        other.resolve({ stdout: "",
          error: "Python engine restarted after a timeout. Please press Run again." });
        pendingRuns.delete(otherId);
      }
      if (worker) worker.terminate();
      worker = null;
      workerGen += 1;
      engineState = "idle";
      setEngineStatus("Python engine: restarting after timeout…");
      // Restart in the background now, so the next Run does not pay the
      // full Pyodide load again.
      ensureEngine().catch(() => {});
      resolve({
        stdout: "",
        error: "Time limit exceeded (8 seconds). Your code may have an infinite loop — check that your while loop variable changes.",
      });
    }, RUN_TIMEOUT_MS);
    pendingRuns.set(id, { resolve, timer });
    worker.postMessage({ type: "run", id, code, stdin: stdin || "" });
  });
}

/* ---------------- Views ---------------- */
function typeLabel(type) {
  return {
    "code": "Coding",
    "predict": "Predict output",
    "fix-bug": "Fix the bug",
    "mini-task": "Mini task",
  }[type] || type;
}

function renderHome() {
  const questions = allQuestions();
  const solved = questions.filter((q) => progress.solved[q.id]).length;
  const pct = questions.length ? Math.round((solved / questions.length) * 100) : 0;
  const next = questions.find((q) => !progress.solved[q.id]);

  const attemptedTopics = playableTopics().filter(
    (t) => t.questions.some((q) => progress.attempts[q.id]));
  let weakTopic = null;
  if (attemptedTopics.length) {
    const weakest = [...attemptedTopics].sort(
      (a, b) => topicConfidence(a) - topicConfidence(b))[0];
    if (topicConfidence(weakest) < 100) weakTopic = weakest;
  }

  $app.innerHTML = `
    <section class="hero">
      <h1>Forgot Python? Recall it in 7 days.</h1>
      <p>No long tutorials, no tough DSA. Read a simple 5-minute doc, solve
         10 easy questions, and get your confidence back — topic by topic.</p>
      <div class="hero-steps">
        <span>1. Read 5 minutes</span><span>2. Practice 10 questions</span>
        <span>3. Get your confidence back</span>
      </div>
      ${next
        ? `<a class="btn btn-light" href="#/question/${next.id}">${solved ? "Continue" : "Start"} practice →</a>
           <span class="small" style="opacity:.85;margin-left:10px">Reading is free · Run/Submit needs a free account</span>`
        : `<span class="btn btn-light">All ${questions.length} questions solved 🎉</span>`}
    </section>

    <section class="dashboard">
      <div class="stat-card">
        <div class="label">Overall progress</div>
        <div class="value">${solved}/${questions.length} <span class="small muted">(${pct}%)</span></div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="stat-card">
        <div class="label">Topics playable</div>
        <div class="value">${playableTopics().length} of ${curriculum.topics.length}</div>
        <div class="small muted">${playableTopics().length === curriculum.topics.length ? "All topics playable" : "Rest are coming soon"}</div>
      </div>
      <div class="stat-card">
        <div class="label">${weakTopic ? "Revise this topic" : "Start here"}</div>
        <div class="value" style="font-size:1.15rem;padding-top:6px">
          ${weakTopic
            ? `<a href="#/topic/${weakTopic.id}">${esc(weakTopic.title)}</a>`
            : `<a href="#/topic/${playableTopics()[0].id}">${esc(playableTopics()[0].title)}</a>`}
        </div>
        <div class="small muted">${weakTopic
          ? `Confidence ${topicConfidence(weakTopic)}% — lowest so far`
          : "First topic, easiest start"}</div>
      </div>
    </section>

    <h2 class="section-title">Python Basics roadmap — 15 topics, 150 questions</h2>
    <section class="topic-grid">
      ${curriculum.topics.map((topic) => {
        const playable = topic.status === "playable";
        const conf = topicConfidence(topic);
        const done = playable && topicSolved(topic) === topic.questions.length;
        return `
        <article class="topic-card ${playable ? "" : "coming"}">
          <div class="topic-head">
            <span class="topic-num">${topic.order}</span>
            ${done ? `<span class="badge badge-done">Completed ✓</span>`
              : playable ? `<span class="badge badge-playable">Playable · 10 questions</span>`
              : `<span class="badge badge-soon">Coming soon</span>`}
          </div>
          <h3>${esc(topic.title)}</h3>
          <p>${esc(topic.tagline)}</p>
          ${playable ? `
            <div class="confidence-row"><span>Confidence</span>
              <strong>${conf}% (${topicSolved(topic)}/${topic.questions.length})</strong></div>
            <div class="progress-bar"><div class="progress-fill" style="width:${conf}%"></div></div>
            <a class="btn btn-small" href="#/topic/${topic.id}" style="align-self:flex-start">
              ${topicSolved(topic) ? "Continue topic" : "Read doc & practice"}</a>`
          : `<span class="small muted">Doc + 10 questions coming soon</span>`}
        </article>`;
      }).join("")}
    </section>

    <div style="margin-top:28px">
      <button class="btn btn-danger-ghost btn-small" id="reset-progress">Reset all progress</button>
    </div>`;

  document.getElementById("reset-progress").addEventListener("click", () => {
    if (confirm("Reset all progress, drafts and confidence? This cannot be undone.")) {
      progress = emptyProgress();
      localStorage.setItem(storageKey(), JSON.stringify(progress));
      const user = getUser();
      if (user) {
        // Explicit reset may overwrite even an unread remote row.
        saveUserProgressNow(user.id, progress).then((ok) => {
          if (ok) { remoteUnknown = false; setSyncNotice(""); }
          else setSyncNotice("Progress could not be saved online — will retry.");
        });
      }
      updateHeader();
      renderHome();
    }
  });
  window.scrollTo(0, 0);
}

function renderTopic(topicId) {
  const topic = findTopic(topicId);
  if (!topic || topic.status !== "playable") {
    $app.innerHTML = `<div class="panel"><h2>Topic not available yet</h2>
      <p>This topic is coming soon.</p><a class="btn" href="#/">← Back to roadmap</a></div>`;
    return;
  }
  const doc = topic.doc;
  $app.innerHTML = `
    <div class="breadcrumb"><a href="#/">Roadmap</a> › Topic ${topic.order}</div>
    <h1 style="margin:4px 0 4px">${esc(topic.title)}</h1>
    <p class="muted" style="margin-top:0">${esc(topic.tagline)} ·
      Confidence <strong>${topicConfidence(topic)}%</strong>
      (${topicSolved(topic)}/${topic.questions.length} solved)</p>

    <section class="doc-card">
      <h2>📖 5-minute doc</h2>
      <p>${esc(doc.meaning)}</p>
      <h3>Syntax</h3>
      <pre class="code">${esc(doc.syntax)}</pre>
      <h3>Examples</h3>
      ${doc.examples.map((ex) => `
        <p style="margin-bottom:2px"><strong>${esc(ex.title)}</strong></p>
        <pre class="code">${esc(ex.code)}</pre>
        <pre class="code example-output">Output: ${esc(ex.output)}</pre>`).join("")}
      <h3>Common mistakes</h3>
      <ul>${doc.mistakes.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
      <h3>Remember in 5 lines</h3>
      <div class="revision"><ol>${doc.revision.map((r) => `<li>${esc(r)}</li>`).join("")}</ol></div>
    </section>

    <h2 class="section-title">Practice — 10 questions</h2>
    <section class="question-list">
      ${topic.questions.map((q, i) => {
        const solved = progress.solved[q.id];
        const attempted = progress.attempts[q.id];
        return `
        <a class="question-row" href="#/question/${q.id}">
          <span class="q-status ${solved ? "solved" : attempted ? "attempted" : ""}">
            ${solved ? "✓" : i + 1}</span>
          <span class="q-title">${esc(q.title)}</span>
          <span class="q-type">${typeLabel(q.type)}</span>
        </a>`;
      }).join("")}
    </section>`;
  window.scrollTo(0, 0);
}

function renderQuestion(questionId) {
  const found = findQuestion(questionId);
  if (!found) {
    $app.innerHTML = `<div class="panel"><h2>Question not found</h2>
      <a class="btn" href="#/">← Back to roadmap</a></div>`;
    return;
  }
  const { topic, question: q } = found;
  const index = topic.questions.findIndex((item) => item.id === q.id);
  const prev = topic.questions[index - 1];
  const nextQ = topic.questions[index + 1];
  const isPredict = q.type === "predict";
  const attempts = progress.attempts[q.id] || 0;
  const hintsShown = progress.hintsUsed[q.id] || 0;
  const draft = progress.drafts[q.id];

  $app.innerHTML = `
    <div class="breadcrumb"><a href="#/">Roadmap</a> ›
      <a href="#/topic/${topic.id}">${esc(topic.title)}</a> › Question ${index + 1} of ${topic.questions.length}</div>
    <h1 style="margin:4px 0 14px">${esc(q.title)}
      <span class="q-type">${typeLabel(q.type)}</span>
      ${progress.solved[q.id] ? `<span class="badge badge-done">Solved ✓</span>` : ""}</h1>

    <div class="q-layout">
      <section class="panel">
        <h2 style="font-size:1.1rem">Problem</h2>
        <p class="statement">${esc(q.statement)}</p>
        ${isPredict ? `
          <h4 class="small muted" style="margin-bottom:6px">CODE</h4>
          <pre class="code">${esc(q.snippet)}</pre>
          <p class="small muted">Type the exact output in the answer box. One line per print().</p>`
        : `
          <div class="example-box">
            <div><h4>Example input</h4><pre class="code">${esc(q.example.input || "(no input)")}</pre></div>
            <div><h4>Example output</h4><pre class="code">${esc(q.example.output)}</pre></div>
          </div>
          <p class="small muted">Submit checks ${q.tests.length} test cases
            (1 visible + ${q.tests.length - 1} hidden). Output must match exactly —
            labels, spaces and capital letters matter.</p>`}
        <div id="hints-area">
          ${q.hints.slice(0, hintsShown).map((h, i) =>
            `<div class="hint-box"><strong>Hint ${i + 1}:</strong> ${esc(h)}</div>`).join("")}
        </div>
        <div class="actions">
          <button class="btn btn-ghost btn-small" id="hint-btn"
            ${hintsShown >= q.hints.length ? "disabled" : ""}>
            ${hintsShown >= q.hints.length ? "All hints shown" : `Show hint ${hintsShown + 1} of ${q.hints.length}`}</button>
          <button class="btn btn-ghost btn-small" id="solution-btn" ${attempts ? "" : "disabled"}
            title="${attempts ? "" : "Submit at least once to unlock the solution"}">
            ${attempts ? "Show solution" : "Solution unlocks after first submit"}</button>
        </div>
        <div id="solution-area"></div>
      </section>

      <section class="panel">
        ${isPredict ? `
          <label class="field-label" for="answer" style="margin-top:0">Your predicted output</label>
          <textarea id="answer" class="answer-box" spellcheck="false"
            placeholder="Type the exact output here…">${esc(draft ?? "")}</textarea>`
        : `
          <label class="field-label" for="editor" style="margin-top:0">Your Python code</label>
          <div class="editor-wrap">
            <div class="line-numbers" id="line-numbers">1</div>
            <textarea id="editor" class="editor" spellcheck="false"
              autocapitalize="off" autocomplete="off">${esc(draft ?? q.starterCode)}</textarea>
          </div>
          <label class="field-label" for="stdin">Input (stdin) — one value per line</label>
          <textarea id="stdin" class="stdin-box" spellcheck="false">${esc(q.example.input)}</textarea>`}
        <div class="actions">
          ${isPredict ? "" : `<button class="btn btn-ghost" id="run-btn" title="Shortcut: Ctrl + Enter">▶ Run</button>`}
          <button class="btn btn-green" id="submit-btn">Submit</button>
          ${isPredict ? "" : `<button class="btn btn-ghost btn-small" id="reset-code">Reset code</button>`}
          <button class="btn btn-ghost btn-small" id="retry-engine" style="display:${engineState === "error" ? "" : "none"}">Retry Python engine</button>
        </div>
        ${isLoggedIn() ? "" : authGateHtml()}
        <div id="verdict-area" aria-live="polite"></div>
        <div id="output-area" aria-live="polite"></div>
      </section>
    </div>

    <div class="nav-row">
      ${prev ? `<a class="btn btn-ghost btn-small" href="#/question/${prev.id}">← Previous question</a>`
             : `<a class="btn btn-ghost btn-small" href="#/topic/${topic.id}">← Topic doc</a>`}
      ${nextQ ? `<a class="btn btn-small" href="#/question/${nextQ.id}">Next question →</a>`
              : `<a class="btn btn-small" href="#/topic/${topic.id}">Finish topic ✓</a>`}
    </div>`;
  window.scrollTo(0, 0);
  if (!isPredict) ensureEngine().catch(() => {}); // warm compiler while reading
  if (!isLoggedIn()) rememberReturnHash();

  /* ----- wiring ----- */
  const editor = document.getElementById("editor");
  const answer = document.getElementById("answer");
  const stdinBox = document.getElementById("stdin");
  const outputArea = document.getElementById("output-area");
  const verdictArea = document.getElementById("verdict-area");
  const retryBtn = document.getElementById("retry-engine");
  syncRetryButton();

  function saveDraft() {
    progress.drafts[q.id] = isPredict ? answer.value : editor.value;
    saveProgress();
  }

  if (editor) {
    const lineNumbers = document.getElementById("line-numbers");
    const syncLines = () => {
      const count = editor.value.split("\n").length;
      lineNumbers.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
      lineNumbers.scrollTop = editor.scrollTop;
    };
    editor.addEventListener("input", () => { syncLines(); saveDraft(); });
    editor.addEventListener("scroll", () => { lineNumbers.scrollTop = editor.scrollTop; });
    editor.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        const btn = document.getElementById("run-btn");
        if (btn && !btn.disabled) btn.click();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const { selectionStart: s, selectionEnd: en } = editor;
        editor.setRangeText("    ", s, en, "end");
        syncLines(); saveDraft();
      } else if (e.key === "Enter") {
        // Keep indentation, add one level after a colon line.
        const before = editor.value.slice(0, editor.selectionStart);
        const line = before.split("\n").pop();
        const indent = (line.match(/^\s*/) || [""])[0] + (line.trimEnd().endsWith(":") ? "    " : "");
        if (indent) {
          e.preventDefault();
          editor.setRangeText("\n" + indent, editor.selectionStart, editor.selectionEnd, "end");
          syncLines(); saveDraft();
        }
      }
    });
    syncLines();
    document.getElementById("reset-code").addEventListener("click", () => {
      editor.value = q.starterCode;
      syncLines(); saveDraft();
    });
  }
  if (answer) answer.addEventListener("input", saveDraft);

  document.getElementById("hint-btn").addEventListener("click", (event) => {
    // Update in place: a full re-render would lose the custom stdin,
    // run output and scroll position the student is looking at.
    progress.hintsUsed[q.id] = Math.min((progress.hintsUsed[q.id] || 0) + 1, q.hints.length);
    saveProgress();
    const shown = progress.hintsUsed[q.id];
    document.getElementById("hints-area").innerHTML =
      q.hints.slice(0, shown).map((h, i) =>
        `<div class="hint-box"><strong>Hint ${i + 1}:</strong> ${esc(h)}</div>`).join("");
    const btn = event.currentTarget;
    btn.disabled = shown >= q.hints.length;
    btn.textContent = shown >= q.hints.length
      ? "All hints shown" : `Show hint ${shown + 1} of ${q.hints.length}`;
  });

  document.getElementById("solution-btn").addEventListener("click", () => {
    document.getElementById("solution-area").innerHTML = `
      <div class="solution-box">
        <h3 style="margin-bottom:4px">Solution</h3>
        <pre class="code">${esc(isPredict ? q.expectedAnswer : q.solution)}</pre>
        <p><strong>Why it works:</strong> ${esc(q.explanation)}</p>
      </div>`;
  });

  retryBtn.addEventListener("click", async () => {
    retryBtn.style.display = "none";
    outputArea.innerHTML = `<div class="output-box">Loading Python engine…</div>`;
    try {
      await ensureEngine({ retry: true });
      outputArea.innerHTML = `<div class="output-box">Python engine ready ✓ Now press Run or Submit.</div>`;
    } catch (err) {
      outputArea.innerHTML = `<div class="output-box error">${esc(err.message)}</div>`;
      retryBtn.style.display = "";
    }
  });

  function showEngineProblem(message) {
    outputArea.innerHTML = `<div class="output-box error">${esc(message)}</div>`;
    retryBtn.style.display = "";
  }

  const runBtn = document.getElementById("run-btn");
  const submitBtnEl = document.getElementById("submit-btn");
  let busy = false;
  function setBusy(value) {
    busy = value;
    if (runBtn) runBtn.disabled = value;
    if (submitBtnEl) submitBtnEl.disabled = value;
  }
  if (runBtn) {
    runBtn.addEventListener("click", async () => {
      if (!requirePracticeLogin()) {
        verdictArea.innerHTML = authGateHtml();
        return;
      }
      if (busy) return;
      setBusy(true);
      outputArea.innerHTML = `<div class="output-box">${engineState === "ready"
        ? "Running…" : "Loading Python engine… first load takes a few seconds."}</div>`;
      try {
        const result = await runPython(editor.value, stdinBox.value);
        if (result.error && engineState === "error") { showEngineProblem(result.error); return; }
        outputArea.innerHTML = result.error
          ? `<div class="output-box error">${esc(result.stdout)}${result.stdout ? "\n" : ""}${esc(result.error)}</div>`
          : `<div class="output-box">${esc(result.stdout || "(no output)")}</div>`;
      } catch (err) {
        showEngineProblem(err.message);
      } finally {
        setBusy(false);
      }
    });
  }

  document.getElementById("submit-btn").addEventListener("click", async (e) => {
    if (!requirePracticeLogin()) {
      verdictArea.innerHTML = authGateHtml();
      return;
    }
    if (busy) return;
    const submitBtn = e.currentTarget;
    setBusy(true);
    verdictArea.innerHTML = "";
    outputArea.innerHTML = `<div class="output-box">${!isPredict && engineState !== "ready"
      ? "Loading Python engine… first load takes a few seconds, then tests run."
      : "Checking your tests…"}</div>`;

    try {
      let results = [];
      if (isPredict) {
        const ok = normalize(answer.value) === normalize(q.expectedAnswer);
        results = [{ ok, hidden: false, expected: q.expectedAnswer, got: answer.value, error: "" }];
      } else {
        for (const test of q.tests) {
          const result = await runPython(editor.value, test.stdin);
          if (result.error && engineState === "error") throw new Error(result.error);
          results.push({
            ok: !result.error && normalize(result.stdout) === normalize(test.expectedStdout),
            hidden: test.hidden,
            stdin: test.stdin,
            expected: test.expectedStdout,
            got: result.stdout,
            error: result.error,
          });
        }
      }

      // Count the attempt only once tests actually ran: an engine-load
      // failure is not a student attempt and must not unlock the solution.
      progress.attempts[q.id] = (progress.attempts[q.id] || 0) + 1;
      saveProgress();
      const passed = results.filter((r) => r.ok).length;
      const allPassed = passed === results.length;
      if (allPassed) {
        progress.solved[q.id] = true;
        saveProgress();
        flushProgressNow();
        updateHeader();
      }
      const user = getUser();
      if (user) {
        recordSubmission({
          userId: user.id,
          questionId: q.id,
          code: isPredict ? answer.value : editor.value,
          passed: allPassed,
          testsPassed: passed,
          testsTotal: results.length,
        });
      }

      verdictArea.innerHTML = allPassed
        ? `<div class="verdict pass">🎉 Accepted — all ${results.length} test${results.length > 1 ? "s" : ""} passed!
             Confidence for ${esc(topic.title)} is now ${topicConfidence(topic)}%.
             ${nextQ ? `<a href="#/question/${nextQ.id}">Next question →</a>` : ""}</div>`
        : `<div class="verdict fail">${passed}/${results.length} tests passed.
             Check the failing test below, use a hint if needed, and submit again.
             Solution is now unlocked.</div>`;

      outputArea.innerHTML = results.map((r, i) => `
        <div class="test-result ${r.ok ? "pass" : "fail"}">
          <span class="t-head">${r.ok ? "✓" : "✗"} Test ${i + 1}${r.hidden ? " (hidden)" : ""}</span>
          ${r.ok ? "" : r.hidden && !isPredict
            ? `<pre>Hidden test failed. Think about edge cases: zero, negative, boundary values.</pre>`
            : `<pre>${r.stdin ? `Input:\n${esc(r.stdin)}\n` : ""}Expected:\n${esc(r.expected)}\nYour output:\n${esc(r.got || "(no output)")}${r.error ? `\nError: ${esc(r.error)}` : ""}</pre>`}
        </div>`).join("");

      // Unlock solution button after first submit without losing output.
      const solutionBtn = document.getElementById("solution-btn");
      if (solutionBtn && solutionBtn.disabled) {
        solutionBtn.disabled = false;
        solutionBtn.textContent = "Show solution";
      }
    } catch (err) {
      outputArea.innerHTML = "";
      showEngineProblem(err.message);
    } finally {
      setBusy(false);
    }
  });
}

/* ---------------- Router & boot ---------------- */
function route() {
  if (!curriculum) return;
  const hash = location.hash || "#/";
  const parts = hash.replace(/^#\//, "").split("/");
  // Remember the last reading page so login returns there (and a stale
  // return hash from an earlier session cannot hijack the redirect).
  if (!isLoggedIn() && ["", "topic", "question"].includes(parts[0])) {
    rememberReturnHash();
  }
  if (parts[0] === "signup") renderAuthPage("signup");
  else if (parts[0] === "login") renderAuthPage("login");
  else if (parts[0] === "account") renderAccountPage();
  else if (parts[0] === "reset-password") renderResetPasswordPage();
  else if (parts[0] === "topic" && parts[1]) renderTopic(parts[1]);
  else if (parts[0] === "question" && parts[1]) renderQuestion(parts[1]);
  else renderHome();
  updateHeader();
}

window.addEventListener("hashchange", route);

async function boot() {
  const isRecoveryLink = location.hash.includes("type=recovery");
  const res = await fetch("data/curriculum.json");
  if (!res.ok) throw new Error("Could not load data/curriculum.json");
  curriculum = await res.json();
  progress = readStoredProgress(STORAGE_KEY);
  route(); // show the roadmap immediately; auth loads in the background
  warmEngineWhenIdle();
  try {
    await initAuth();
  } catch (err) {
    console.warn("Auth could not start:", err);
  }
  await hydrateProgressForSession();
  if (isRecoveryLink && isLoggedIn()) location.hash = "#/reset-password";
  window.addEventListener("online", () => {
    retryProgressSync();
  });
  if (document.addEventListener) {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushProgressNow();
    });
  }
  let lastAuthUserId = getUser() ? getUser().id : null;
  onAuthChange(async () => {
    const userId = getUser() ? getUser().id : null;
    // Token refresh / duplicate SIGNED_IN for the same user must not
    // re-hydrate and re-render (that would wipe the editor mid-typing).
    if (userId === lastAuthUserId && userId !== null) return;
    lastAuthUserId = userId;
    await hydrateProgressForSession();
    if (isLoggedIn() && (location.hash === "#/signup" || location.hash === "#/login")) {
      location.hash = consumeReturnHash();
      return;
    }
    route();
  });
  route();
}

boot().catch((err) => {
  $app.innerHTML = `<div class="panel">
    <h2>Could not load the curriculum</h2>
    <p>${esc(err.message)}</p>
    <p>Please run the project through a local server (opening index.html directly
       as a file blocks data loading in most browsers):</p>
    <pre class="code">python -m http.server 8000</pre>
    <p>Then open <strong>http://localhost:8000</strong> in your browser.
       In VS Code/Cursor you can also use the Live Server extension.</p>
  </div>`;
});
