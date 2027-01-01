/* DOM-shim UI tests for CodeRecall (no browser needed).
   Run: node --experimental-loader scripts/test-loader.mjs scripts/dom_tests.mjs
   Prints one JSON line per check: {name, ok, evidence}. Exit 1 on failure.
   Supabase is replaced by scripts/fake-supabase.mjs (in-memory), and the
   Pyodide Worker by a mock whose replies the tests control. This verifies
   UI logic/flow; real browser + live Supabase checks stay manual. */
import { readFileSync } from "node:fs";

const results = [];
function check(name, ok, evidence = "") {
  results.push({ name, ok: Boolean(ok), evidence: String(evidence).slice(0, 200) });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- minimal DOM ---------- */
const registry = new Map();
class El {
  constructor(id = "") {
    this.id = id; this._innerHTML = ""; this.textContent = ""; this.value = "";
    this.disabled = false; this.style = {}; this.dataset = {};
    this.className = ""; this.scrollTop = 0;
    this.selectionStart = 0; this.selectionEnd = 0;
    this.listeners = {}; this.attrs = {}; this.submitBtn = null;
  }
  set innerHTML(html) {
    this._innerHTML = html;
    if (this.id === "app" || this.id === "auth-slot") parseInto(html);
  }
  get innerHTML() { return this._innerHTML; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async dispatch(type, event = {}) {
    event.preventDefault ||= () => {};
    event.currentTarget = this;
    event.target = event.target || this;
    for (const fn of this.listeners[type] || []) await fn(event);
  }
  async click() { if (!this.disabled) await this.dispatch("click"); }
  focus() { this.focused = true; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  setRangeText(text, start, end, mode) {
    this.value = this.value.slice(0, start) + text + this.value.slice(end);
    this.selectionStart = this.selectionEnd = start + text.length;
  }
  querySelector(sel) {
    if (sel.includes('type="submit"')) {
      if (!this.submitBtn) this.submitBtn = new El("submit-btn-auto");
      return this.submitBtn;
    }
    return null;
  }
}
let eyeButtons = [];
function unescapeHtml(s) {
  return s.replaceAll("&quot;", '"').replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">").replaceAll("&amp;", "&");
}
function parseInto(html) {
  if (html.includes("eye-toggle")) eyeButtons = [];
  for (const m of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const [, tag, attrs, id] = m;
    if (["app", "engine-status", "overall-progress", "auth-slot"].includes(id)) continue;
    const el = new El(id);
    if (/\bdisabled\b/.test(attrs)) el.disabled = true;
    const typeMatch = attrs.match(/\btype="([^"]+)"/);
    if (typeMatch) el.type = typeMatch[1];
    if (tag === "textarea") {
      const rest = html.slice(m.index + m[0].length);
      const close = rest.indexOf("</textarea>");
      el.value = unescapeHtml(close >= 0 ? rest.slice(0, close) : "");
    }
    registry.set(id, el);
  }
  for (const m of html.matchAll(/<button[^>]*class="eye-toggle"[^>]*data-target="([^"]+)"[^>]*>/g)) {
    const btn = new El("");
    btn.dataset.target = m[1];
    eyeButtons.push(btn);
  }
}
for (const id of ["app", "engine-status", "overall-progress", "auth-slot"]) {
  registry.set(id, new El(id));
}
const appEl = registry.get("app");

globalThis.document = {
  getElementById(id) {
    if (!registry.has(id)) registry.set(id, new El(id));
    return registry.get(id);
  },
  querySelectorAll(sel) {
    if (sel === ".eye-toggle") return eyeButtons;
    return [];
  },
};
const store = () => {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
};
globalThis.localStorage = store();
globalThis.sessionStorage = store();
globalThis.location = { hash: "#/", origin: "http://localhost:8000", pathname: "/",
  protocol: process.env.DOM_TEST_PROTOCOL === "file" ? "file:" : "http:" };
const windowListeners = {};
globalThis.window = globalThis;
globalThis.addEventListener = (t, fn) => { (windowListeners[t] ||= []).push(fn); };
globalThis.scrollTo = () => {};
globalThis.requestIdleCallback = (cb) => cb();
let confirmAnswer = true;
globalThis.confirm = () => confirmAnswer;

const curriculum = JSON.parse(readFileSync(new URL("../data/curriculum.json", import.meta.url), "utf8"));
const failFetch = process.env.DOM_TEST_FAIL_FETCH === "1";
globalThis.fetch = async () => failFetch
  ? { ok: false, status: 404, json: async () => ({}) }
  : { ok: true, status: 200, json: async () => curriculum };

/* Mock Pyodide worker: replies controlled by __workerResponder */
globalThis.__workerResponder = () => ({ stdout: "", error: "" });
globalThis.__workerDelayMs = 0;
globalThis.__workerRuns = 0;
globalThis.__workers = [];
const engineFail = process.env.DOM_TEST_ENGINE_FAIL === "1";
globalThis.Worker = class {
  constructor(url) {
    this.url = String(url);
    this.terminated = false;
    globalThis.__workers.push(this);
  }
  postMessage(msg) {
    if (msg.type === "init") {
      if (engineFail) {
        setTimeout(() => this.onmessage({ data: { type: "load-error",
          error: "Python engine could not load from any CDN. (jsDelivr: boom; unpkg: boom)" } }), 1);
      } else {
        setTimeout(() => this.onmessage({ data: { type: "ready", cdn: "mock" } }), 1);
      }
    } else if (msg.type === "run") {
      globalThis.__workerRuns += 1;
      const reply = () => {
        const r = globalThis.__workerResponder(msg.code, msg.stdin);
        this.onmessage({ data: { type: "result", id: msg.id, stdout: r.stdout, error: r.error } });
      };
      if (globalThis.__workerDelayMs) setTimeout(reply, globalThis.__workerDelayMs);
      else setTimeout(reply, 1);
    }
  }
  terminate() { this.terminated = true; }
};

async function goto(hash) {
  globalThis.location.hash = hash;
  for (const fn of windowListeners.hashchange || []) fn();
  await sleep(5);
}
const el = (id) => document.getElementById(id);
const html = () => appEl.innerHTML;

await import("../app.js");
await sleep(30);

if (failFetch) {
  check("A09 curriculum load failure panel",
    html().includes("Could not load the curriculum") && html().includes("http.server"));
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}

if (engineFail || process.env.DOM_TEST_PROTOCOL === "file") {
  const q1 = curriculum.topics[0].questions[0];
  if (process.env.DOM_TEST_PROTOCOL === "file") {
    check("J-file file:// shows localhost guidance, no worker started",
      el("engine-status").textContent.includes("http://localhost:8000") &&
      globalThis.__workers.length === 0,
      el("engine-status").textContent);
    await goto(`#/question/${q1.id}`);
    check("J-file retry visible on question page (file://)",
      html().includes('id="retry-engine" style="display:"'));
    await el("retry-engine").click(); await sleep(5);
    check("J-file retry explains localhost server",
      el("output-area").innerHTML.includes("http://localhost:8000"),
      el("output-area").innerHTML);
  } else {
    check("J-fail preload failure shows real reason in header",
      el("engine-status").textContent.includes("failed to load") &&
      el("engine-status").textContent.includes("jsDelivr: boom"),
      el("engine-status").textContent);
    check("J-fail failed worker terminated + cache-busted URL",
      globalThis.__workers.length === 1 && globalThis.__workers[0].terminated &&
      globalThis.__workers[0].url.includes("pyodide-worker.js?v="),
      globalThis.__workers[0].url);
    await goto(`#/question/${q1.id}`); // question warm retries once immediately
    await sleep(10);
    check("J-fail retry button visible immediately on question page",
      html().includes('id="retry-engine" style="display:"') &&
      el("retry-engine").style.display === "");
    const beforeAuto = globalThis.__workers.length;
    await sleep(2300); // the single automatic retry fires
    const afterAuto = globalThis.__workers.length;
    await sleep(2300); // and no further automatic retry (no loop)
    check("J-fail auto-retry exactly once, then stops",
      afterAuto === beforeAuto + 1 && globalThis.__workers.length === afterAuto,
      `before=${beforeAuto} afterAuto=${afterAuto} final=${globalThis.__workers.length}`);
    check("J-fail every failed worker terminated",
      globalThis.__workers.every((w) => w.terminated));
    globalThis.__workers[0].onmessage({ data: { type: "ready", cdn: "stale" } });
    check("J-fail stale worker message ignored",
      el("engine-status").textContent.includes("failed to load"));
    const beforeManual = globalThis.__workers.length;
    await el("retry-engine").click(); await sleep(10);
    check("J-fail manual retry starts fresh worker + shows reason",
      globalThis.__workers.length === beforeManual + 1 &&
      el("output-area").innerHTML.includes("could not load from any CDN") &&
      el("retry-engine").style.display === "");
  }
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  const failedEarly = results.filter((r) => !r.ok);
  console.error(`DOM TESTS: ${results.length - failedEarly.length}/${results.length} passed`);
  process.exit(failedEarly.length ? 1 : 0);
}

/* ----- A: roadmap / topics ----- */
check("A01 home loads hero+15 cards",
  html().includes("Forgot Python?") && (html().match(/topic-card/g) || []).length >= 15);
check("A02 15 topics 150 questions playable badges",
  html().includes("15 of 15") && (html().match(/Playable · 10 questions/g) || []).length === 15);
check("A11 start goes to first question", html().includes("#/question/variables-1"));
await goto("#/topic/strings");
check("A03 topic doc renders", html().includes("5-minute doc") &&
  html().includes("Common mistakes") && html().includes("Remember in 5 lines") &&
  (html().match(/question-row/g) || []).length === 10);
await goto("#/topic/xyz");
check("A05 invalid topic friendly", html().includes("Topic not available yet"));
await goto("#/question/xyz");
check("A06 invalid question friendly", html().includes("Question not found"));
await goto("#/topic/lists");
const topicHtml1 = html();
await goto("#/topic/lists");
check("A07 refresh same route reloads", html() === topicHtml1 && html().includes("Lists"));
await goto("#/");
await goto("#/topic/lists");
await goto("#/");
check("A08 back/forward hash navigation", html().includes("roadmap"));

/* ----- B/C: question page, editor, run/submit (fake login active) ----- */
const q1 = curriculum.topics[0].questions[0];
await goto(`#/question/${q1.id}`);
check("B01 coding question statement+example+starter+stdin",
  html().includes("Example input") && el("editor").value === q1.starterCode &&
  el("stdin").value === q1.example.input);
check("C11 solution locked before submit", el("solution-btn").disabled === true);

const editor = el("editor");
editor.value = "if True:";
editor.selectionStart = editor.selectionEnd = editor.value.length;
await editor.dispatch("keydown", { key: "Tab" });
check("B05 Tab inserts 4 spaces", editor.value === "if True:    ");
editor.value = "if True:";
editor.selectionStart = editor.selectionEnd = editor.value.length;
await editor.dispatch("keydown", { key: "Enter" });
check("B06 Enter after colon auto-indents", editor.value === "if True:\n    ");
editor.value = Array.from({ length: 200 }, (_, i) => `x${i} = ${i}`).join("\n");
await editor.dispatch("input");
check("B07/B11 line numbers for 200 lines",
  el("line-numbers").textContent.split("\n").length === 200 &&
  el("line-numbers").textContent.endsWith("200"));
await el("reset-code").click();
check("B09 reset code restores starter", editor.value === q1.starterCode);
editor.value = "print('draft-xyz')";
await editor.dispatch("input");
await goto("#/topic/variables");
await goto(`#/question/${q1.id}`);
check("B08 draft restored after leaving/returning",
  el("editor").value === "print('draft-xyz')" &&
  (localStorage.getItem("coderecall-progress-v1:test-user-1") || "").includes("draft-xyz"));

/* Run with custom stdin + Ctrl+Enter + busy guard */
globalThis.__workerResponder = (code, stdin) =>
  stdin === "hello" ? { stdout: "custom-output\n", error: "" } : { stdout: "ran\n", error: "" };
el("stdin").value = "hello";
await el("run-btn").click();
await sleep(10);
check("C02 run uses custom stdin", el("output-area").innerHTML.includes("custom-output"));
globalThis.__workerResponder = () => ({ stdout: "", error: "" });
await el("run-btn").click();
await sleep(10);
check("C03 no output message", el("output-area").innerHTML.includes("(no output)"));
let runClicks = 0;
const origResponder = globalThis.__workerResponder;
globalThis.__workerResponder = () => { runClicks += 1; return { stdout: "ok\n", error: "" }; };
await el("editor").dispatch("keydown", { key: "Enter", ctrlKey: true });
await sleep(10);
check("B10 Ctrl+Enter runs", runClicks === 1);
globalThis.__workerDelayMs = 60;
globalThis.__workerRuns = 0;
const p1 = el("run-btn").click();
await sleep(5);
const busyDisabled = el("run-btn").disabled && el("submit-btn").disabled;
await el("submit-btn").click();
await p1;
await sleep(80);
check("C07/C08 busy guard disables run+submit, single run",
  busyDisabled && globalThis.__workerRuns === 1,
  `runs=${globalThis.__workerRuns}`);
globalThis.__workerDelayMs = 0;
globalThis.__workerResponder = origResponder;

/* Submit wrong then correct (worker returns expected for solution code) */
const byStdin = Object.fromEntries(q1.tests.map((t) => [t.stdin, t.expectedStdout]));
globalThis.__workerResponder = (code, stdin) =>
  code.includes("WRONG") ? { stdout: "nope\n", error: "" }
    : { stdout: (byStdin[stdin] ?? "") + "\n", error: "" };
el("editor").value = "# WRONG";
await el("submit-btn").click();
await sleep(15);
check("C05 wrong submit shows passed/total + expected vs got",
  el("verdict-area").innerHTML.includes("0/2 tests passed") &&
  el("output-area").innerHTML.includes("Expected:"));
check("C12 solution unlocked after submit", el("solution-btn").disabled === false);
await el("solution-btn").click();
check("C12 solution+explanation shown",
  el("solution-area").innerHTML.includes("Why it works"));
check("C06 hidden test failure hides data",
  el("output-area").innerHTML.includes("Hidden test failed") &&
  !el("output-area").innerHTML.includes(q1.tests[1].expectedStdout));
el("editor").value = q1.solution;
await el("submit-btn").click();
await sleep(15);
check("C04 correct submit accepted + confidence",
  el("verdict-area").innerHTML.includes("Accepted") &&
  el("verdict-area").innerHTML.includes("Confidence"));
check("D01 confidence 10% after 1/10 + header count",
  el("verdict-area").innerHTML.includes("10%") &&
  el("overall-progress").textContent.includes("1/150"));
const stored = JSON.parse(localStorage.getItem("coderecall-progress-v1:test-user-1"));
check("C13 attempts counted", stored.attempts[q1.id] === 2, `attempts=${stored.attempts[q1.id]}`);
await sleep(1400); // let 1.2s debounce flush
check("F01/F07 progress+submission recorded (fake DB)",
  globalThis.__fakeDb.calls.some((c) => c.table === "user_progress") &&
  globalThis.__fakeDb.calls.some((c) => c.table === "submissions" && c.row.passed === true),
  JSON.stringify(globalThis.__fakeDb.calls.map((c) => c.table + ":" + c.op)));

/* Hints */
const q2 = curriculum.topics[0].questions[1]; // predict
await goto(`#/question/${q2.id}`);
check("B02 predict question: snippet+answer, no run",
  html().includes("Your predicted output") && !html().includes('id="run-btn"'));
await el("hint-btn").click(); await sleep(5);
await el("hint-btn").click(); await sleep(5);
check("C09/C10 hints one by one and persist",
  el("hints-area").innerHTML.includes("Hint 1") && el("hints-area").innerHTML.includes("Hint 2") &&
  JSON.parse(localStorage.getItem("coderecall-progress-v1:test-user-1")).hintsUsed[q2.id] === 2);
await el("hint-btn").click(); await sleep(5);
check("C09 all hints shown disabled", el("hint-btn").disabled === true);

/* Predict grading: wrong case rejected, trailing blank accepted */
el("answer").value = q2.expectedAnswer.toLowerCase() === q2.expectedAnswer
  ? q2.expectedAnswer + "X" : q2.expectedAnswer.toLowerCase();
await el("submit-btn").click(); await sleep(10);
check("B14 predict wrong answer rejected with expected shown",
  el("verdict-area").innerHTML.includes("0/1") &&
  el("output-area").innerHTML.includes("Expected:"));
el("answer").value = q2.expectedAnswer + "\n\n";
await el("submit-btn").click(); await sleep(10);
check("B13 predict trailing blank lines accepted",
  el("verdict-area").innerHTML.includes("Accepted"));

/* Fix-bug + mini-task presence */
const fixQ = curriculum.topics.flatMap((t) => t.questions).find((q) => q.type === "fix-bug");
await goto(`#/question/${fixQ.id}`);
check("B03 fix-bug starter shown", html().includes("Fix the bug") && el("editor").value === fixQ.starterCode);
const miniQ = curriculum.topics[0].questions[9];
await goto(`#/question/${miniQ.id}`);
check("B04 mini-task renders", html().includes("Mini task"));

/* Weak topic + continue label + reset cancel/confirm */
await goto("#/");
check("A12 continue label after solving", html().includes("Continue practice"));
check("D03 weak topic suggested", html().includes("Revise this topic"));
confirmAnswer = false;
await el("reset-progress").click(); await sleep(5);
check("D08 reset cancel keeps progress",
  el("overall-progress").textContent.includes("2/150"));
confirmAnswer = true;
await el("reset-progress").click(); await sleep(10);
check("D07 reset confirm clears to 0/150",
  el("overall-progress").textContent.includes("0/150") &&
  globalThis.__fakeDb.progressRow &&
  Object.keys(globalThis.__fakeDb.progressRow.solved).length === 0);

/* Corrupted storage */
localStorage.setItem("coderecall-progress-v1", "{not json!!");
await goto("#/topic/variables");
await goto("#/");
check("D09 corrupted localStorage does not crash", html().includes("roadmap"));

/* ----- Auth UI (fake backend) ----- */
await goto("#/");
await el("header-logout").click();
await sleep(15);
check("E15 logout locks practice, reading open",
  html().includes("roadmap") && el("auth-slot").innerHTML.includes("Log in"));
await goto(`#/question/${q1.id}`);
check("E16 guest gate shown", html().includes("Sign up or log in to run"));
await el("run-btn").click(); await sleep(5);
check("E16 guest run blocked with gate",
  el("verdict-area").innerHTML.includes("Sign up or log in"));
await goto("#/signup");
check("F04 setup notice when keys placeholder",
  html().includes("Connect Supabase"));
check("E02 name optional label", html().includes("(optional)"));
const eyes = eyeButtons;
check("E07 two eye toggles on signup", eyes.length === 2, `eyes=${eyes.length}`);
await eyes[0].click();
check("E07 password eye shows", el("password").type === "text" &&
  el("confirm-password").type === "password",
  `pw=${el("password").type} confirm=${el("confirm-password").type} listeners=${(eyes[0].listeners.click||[]).length}`);
await eyes[1].click();
check("E07 confirm eye independent", el("confirm-password").type === "text");
await eyes[0].click();
check("E07 eye hides again", el("password").type === "password");

async function submitAuth(email, password, confirm) {
  el("email").value = email;
  el("password").value = password;
  if (confirm !== undefined && registry.has("confirm-password")) {
    el("confirm-password").value = confirm;
  }
  const form = el("auth-form");
  form.submitBtn = new El("auth-submit");
  await form.dispatch("submit", { target: form });
  await sleep(10);
  return el("auth-status").textContent;
}
check("E05 invalid email error",
  (await submitAuth("not-an-email", "secret1", "secret1")).includes("valid email"));
check("E04 short password error",
  (await submitAuth("a@b.com", "123", "123")).includes("at least 6"));
check("E03 mismatched confirm error",
  (await submitAuth("a@b.com", "secret1", "secret2")).includes("do not match"));
check("E06 already registered error (fake backend)",
  (await submitAuth("taken@example.com", "secret1", "secret1")).includes("already has an account"));
check("E01 signup logs in immediately (fake backend)",
  (await submitAuth("new@example.com", "secret1", "secret1")).includes("Welcome") ||
  el("auth-slot").innerHTML.includes("Log out"));
await goto("#/account");
await sleep(10);
check("F08 account page shows profile (fake backend)",
  html().includes("student@example.com"));
await el("account-logout").click(); await sleep(15);
await goto("#/account");
check("E18 account page logged out redirects to login",
  globalThis.location.hash === "#/login" || html().includes("Log in to CodeRecall"));
await goto("#/login");
check("E08 login eye toggle", eyeButtons.length === 1);
await eyeButtons[0].click();
check("E08 login password shows", el("password").type === "text");
el("email").value = "";
await el("forgot-password").click(); await sleep(5);
check("E13 forgot without email asks first",
  el("auth-status").textContent.includes("type your email"));
el("email").value = "student@example.com";
await el("forgot-password").click(); await sleep(10);
check("E12 forgot sends reset (fake backend)",
  el("auth-status").textContent.includes("reset link") &&
  globalThis.__fakeDb.calls.some((c) => c.op === "reset"));
check("E10/E11 wrong password friendly error",
  (await submitAuth("student@example.com", "wrongpass")).includes("Wrong email or password"));
const loginOk = await submitAuth("student@example.com", "secret1");
await sleep(15);
check("E09 login correct returns to previous page",
  el("auth-slot").innerHTML.includes("Log out"),
  `status=${loginOk} hash=${globalThis.location.hash}`);
/* Reset password page */
await goto("#/reset-password");
el("password").value = "newpass1";
el("confirm-password").value = "newpass2";
let form = el("reset-form"); form.submitBtn = new El("r1");
await form.dispatch("submit", { target: form }); await sleep(5);
check("E12 reset page mismatch error",
  el("auth-status").textContent.includes("do not match"));
el("confirm-password").value = "newpass1";
form = el("reset-form"); form.submitBtn = new El("r2");
await form.dispatch("submit", { target: form }); await sleep(10);
check("E12 reset page updates password (fake backend)",
  globalThis.__fakeDb.calls.some((c) => c.op === "updatePassword"));

console.log(results.map((r) => JSON.stringify(r)).join("\n"));
const failed = results.filter((r) => !r.ok);
console.error(`DOM TESTS: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
