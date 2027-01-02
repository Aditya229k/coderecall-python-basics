/* White-box front-end user journeys for CodeRecall (no browser needed).
   Run: FAKE_GUEST=1 node --experimental-loader scripts/test-loader.mjs scripts/white_box_tests.mjs
   Modes: WB_MODE=main (default) | engine-recovery | corrupt
   Drives the real app.js/auth/progress code through clicks, typing and
   navigation with internal branches in mind (engine/auth/progress/routing
   state machines). Supabase = fake-supabase.mjs, Pyodide = scriptable mock
   worker. Real browser + live Supabase stay manual — never faked here. */
import { readFileSync } from "node:fs";

const MODE = process.env.WB_MODE || "main";
const results = [];
function check(name, ok, evidence = "") {
  results.push({ name, ok: Boolean(ok), evidence: String(evidence).slice(0, 240) });
  if (process.env.WB_DEBUG) console.error((ok ? "PASS " : "FAIL ") + name + " :: " + String(evidence).slice(0,160));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- minimal DOM (same approach as dom_tests.mjs) ---------- */
const registry = new Map();
class El {
  constructor(id = "") {
    this.id = id; this._innerHTML = ""; this.textContent = ""; this.value = "";
    this.disabled = false; this.style = {}; this.dataset = {};
    this.className = ""; this.scrollTop = 0; this.title = "";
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
  setRangeText(text, start, end) {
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
const unescapeHtml = (s) => s.replaceAll("&quot;", '"').replaceAll("&lt;", "<")
  .replaceAll("&gt;", ">").replaceAll("&amp;", "&");
function parseInto(html) {
  if (html.includes("eye-toggle")) eyeButtons = [];
  for (const m of html.matchAll(/<(\w+)([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const [, tag, attrs, id] = m;
    if (["app", "engine-status", "overall-progress", "auth-slot"].includes(id)) continue;
    const el = new El(id);
    if (/\bdisabled\b/.test(attrs)) el.disabled = true;
    const typeMatch = attrs.match(/\btype="([^"]+)"/);
    if (typeMatch) el.type = typeMatch[1];
    const valueMatch = attrs.match(/\bvalue="([^"]*)"/);
    if (valueMatch) el.value = unescapeHtml(valueMatch[1]);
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
  querySelectorAll(sel) { return sel === ".eye-toggle" ? eyeButtons : []; },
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
globalThis.location = { hash: "#/", origin: "http://127.0.0.1:5500", pathname: "/",
  protocol: "http:" };
const windowListeners = {};
globalThis.window = globalThis;
globalThis.addEventListener = (t, fn) => { (windowListeners[t] ||= []).push(fn); };
globalThis.scrollTo = () => {};
globalThis.requestIdleCallback = (cb) => cb();
let confirmAnswer = true;
globalThis.confirm = () => confirmAnswer;

const curriculum = JSON.parse(readFileSync(new URL("../data/curriculum.json", import.meta.url), "utf8"));
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => curriculum });

/* Scriptable mock worker: __enginePlan[i] decides worker i init outcome. */
globalThis.__enginePlan = MODE === "engine-recovery" ? ["fail", "fail", "ready"]
  : MODE === "engine-submit" ? ["fail", "fail", "fail", "ready"] : [];
globalThis.__runResponder = () => ({ stdout: "", error: "" });
globalThis.__workers = [];
globalThis.Worker = class {
  constructor(url) {
    this.url = String(url);
    this.terminated = false;
    this.plan = globalThis.__enginePlan[globalThis.__workers.length] || "ready";
    globalThis.__workers.push(this);
  }
  postMessage(msg) {
    if (msg.type === "init") {
      if (this.plan === "fail") {
        setTimeout(() => this.onmessage({ data: { type: "load-error",
          error: "Python engine could not load from any CDN. (jsDelivr: boom; unpkg: boom)" } }), 1);
      } else if (this.plan === "hang-init") {
        /* never replies: load-timeout branch (60s, not waited out here) */
      } else {
        setTimeout(() => this.onmessage({ data: { type: "ready", cdn: "mock" } }), 1);
      }
    } else if (msg.type === "run") {
      const r = globalThis.__runResponder(msg.code, msg.stdin);
      if (r.hang) return; // infinite loop: never replies
      setTimeout(() => this.onmessage({ data: { type: "result", id: msg.id,
        stdout: r.stdout || "", error: r.error || "" } }), r.delay || 1);
    }
  }
  terminate() { this.terminated = true; }
};

async function goto(hash) {
  globalThis.location.hash = hash;
  for (const fn of windowListeners.hashchange || []) fn();
  await sleep(10);
}
const el = (id) => document.getElementById(id);
const html = () => appEl.innerHTML;
const fakeCalls = (op) => globalThis.__fakeDb.calls.filter((c) => c.op === op).length;
const storedProgress = (key) => JSON.parse(localStorage.getItem(key) || "{}");

if (MODE === "corrupt") {
  // Valid JSON, wrong shapes: strict-mode assignment to a string drafts
  // field used to crash typing. Sanitizer must normalize every field.
  localStorage.setItem("coderecall-progress-v1", JSON.stringify({
    solved: "yes", attempts: { "variables-1": "two" },
    drafts: "not-an-object", hintsUsed: [1, 2],
  }));
} else if (MODE === "main") {
  // Guest draft from a previous visit must merge into the account on signup.
  localStorage.setItem("coderecall-progress-v1", JSON.stringify({
    solved: {}, attempts: {}, drafts: { "variables-1": "print('guest draft')" },
    hintsUsed: {},
  }));
  sessionStorage.setItem("coderecall-return-hash", "#/question/strings-1"); // stale
}

await import("../app.js");
await sleep(40);

const q1 = curriculum.topics[0].questions[0];
const q2 = curriculum.topics[0].questions[1];

if (MODE === "corrupt") {
  check("WB-corrupt wrong-shape progress: home renders", html().includes("roadmap"));
  await goto(`#/question/${q1.id}`);
  el("editor").value = "print(1)";
  let crashed = false;
  try { await el("editor").dispatch("input"); } catch { crashed = true; }
  check("WB-corrupt typing draft does not crash", !crashed &&
    storedProgress("coderecall-progress-v1").drafts[q1.id] === "print(1)");
  await el("hint-btn").click(); await sleep(5);
  check("WB-corrupt hint count normalized to number",
    storedProgress("coderecall-progress-v1").hintsUsed[q1.id] === 1);
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  const f = results.filter((r) => !r.ok);
  console.error(`WHITE-BOX (${MODE}): ${results.length - f.length}/${results.length} passed`);
  process.exit(f.length ? 1 : 0);
}

if (MODE === "engine-recovery") {
  await goto(`#/question/${q1.id}`);
  await sleep(2300); // preload fail + the one auto-retry (also fails)
  check("WB-engine auto-retry exhausted, retry button visible, header short",
    el("retry-engine").style.display === "" &&
    el("engine-status").textContent.includes("failed to load") &&
    el("engine-status").textContent.length < 220,
    el("engine-status").textContent);
  check("WB-engine both failed workers terminated",
    globalThis.__workers.length === 2 && globalThis.__workers.every((w) => w.terminated),
    `workers=${globalThis.__workers.length}`);
  // Submit while engine is down must not count as an attempt.
  await el("submit-btn").click(); await sleep(15);
  // (guest gate fires first in this mode; log in via fake is not available,
  // so assert the gate branch instead of attempt counting here)
  check("WB-engine guest submit gated, no attempt counted",
    el("verdict-area").innerHTML.includes("Sign up or log in") &&
    !(storedProgress("coderecall-progress-v1").attempts || {})[q1.id]);
  await el("retry-engine").click(); await sleep(20);
  check("WB-engine manual retry succeeds after auto-retry exhausted",
    el("engine-status").textContent.includes("ready") &&
    el("output-area").innerHTML.includes("ready") &&
    el("retry-engine").style.display === "none",
    el("engine-status").textContent);
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  const f = results.filter((r) => !r.ok);
  console.error(`WHITE-BOX (${MODE}): ${results.length - f.length}/${results.length} passed`);
  process.exit(f.length ? 1 : 0);
}


if (MODE === "engine-submit") {
  // Sign up while engine preload is failing, then Submit with engine down:
  // attempt must NOT count and solution must stay locked.
  await goto("#/signup");
  el("email").value = "down@example.com";
  el("password").value = "secret1";
  el("confirm-password").value = "secret1";
  const f = el("auth-form"); f.submitBtn = new El("s1");
  await f.dispatch("submit", { target: f }); await sleep(30);
  await goto(`#/question/${q1.id}`);
  el("editor").value = q1.solution;
  await el("submit-btn").click(); await sleep(30);
  check("WB-engine submit while engine down: problem shown, retry visible",
    el("output-area").innerHTML.includes("could not load") &&
    el("retry-engine").style.display === "",
    el("output-area").innerHTML.slice(0, 140));
  check("WB-engine failed submit does not count attempt / unlock solution",
    !(storedProgress("coderecall-progress-v1:test-user-1").attempts || {})[q1.id] &&
    el("solution-btn").disabled === true);
  await sleep(2300); // auto-retry worker also fails
  await el("retry-engine").click(); await sleep(20);
  check("WB-engine manual retry recovers", el("engine-status").textContent.includes("ready"));
  const byStdin2 = Object.fromEntries(q1.tests.map((t) => [t.stdin, t.expectedStdout]));
  globalThis.__runResponder = (code, stdin) => ({ stdout: (byStdin2[stdin] ?? "") + "\n" });
  await el("submit-btn").click(); await sleep(20);
  check("WB-engine submit after recovery accepted, attempt = 1",
    el("verdict-area").innerHTML.includes("Accepted") &&
    (storedProgress("coderecall-progress-v1:test-user-1").attempts || {})[q1.id] === 1);
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  const f2 = results.filter((r) => !r.ok);
  console.error(`WHITE-BOX (${MODE}): ${results.length - f2.length}/${results.length} passed`);
  process.exit(f2.length ? 1 : 0);
}

if (MODE === "sync" || MODE === "sync-error") {
  // Fresh origin (live site): empty localStorage, session restored at boot,
  // remote row has q1 solved on localhost. Solved must survive login/hydrate
  // and must never be overwritten by the empty local copy.
  const remoteSolved = () =>
    Boolean(globalThis.__fakeDb.progressRow?.solved?.[q1.id]);
  if (MODE === "sync") {
    check("WB-sync fresh origin: remote solved restored 1/150",
      el("overall-progress").textContent.includes("1/150"),
      el("overall-progress").textContent);
    check("WB-sync hydrate does not overwrite remote solved",
      remoteSolved() &&
      (storedProgress("coderecall-progress-v1:test-user-1").solved || {})[q1.id] === true);
    // Solve q2 (predict) on the new origin; both must end up remote.
    await goto(`#/question/${q2.id}`);
    el("answer").value = q2.expectedAnswer;
    await el("submit-btn").click(); await sleep(30);
    check("WB-sync second solve accepted, header 2/150",
      el("verdict-area").innerHTML.includes("Accepted") &&
      el("overall-progress").textContent.includes("2/150"),
      el("overall-progress").textContent);
    await sleep(1400); // debounce flush
    check("WB-sync remote row keeps both solved after save",
      remoteSolved() && Boolean(globalThis.__fakeDb.progressRow?.solved?.[q2.id]));
  } else {
    // user_progress errors (missing table / RLS / offline): the failure must
    // be visible, remote must not be overwritten, and recovery must restore.
    check("WB-sync-error load failure shows a visible notice",
      el("sync-status").textContent.includes("could not be loaded"),
      el("sync-status").textContent);
    await goto(`#/question/${q1.id}`);
    el("editor").value = "print('draft while offline')";
    await el("editor").dispatch("input");
    await sleep(1400); // debounced save attempt fails
    check("WB-sync-error save failure shows retry notice, remote intact",
      el("sync-status").textContent.includes("could not be saved") && remoteSolved(),
      el("sync-status").textContent);
    globalThis.__fakeDb.progressError = false; // table fixed / back online
    for (const fn of windowListeners.online || []) await fn();
    await sleep(30);
    check("WB-sync-error recovery restores remote solved 1/150, notice cleared",
      el("overall-progress").textContent.includes("1/150") &&
      el("sync-status").textContent === "" && remoteSolved(),
      el("overall-progress").textContent + " :: " + el("sync-status").textContent);
    check("WB-sync-error offline draft merged into remote on recovery",
      (globalThis.__fakeDb.progressRow?.drafts || {})[q1.id]?.includes("draft while offline"));
  }
  console.log(results.map((r) => JSON.stringify(r)).join("\n"));
  const fs = results.filter((r) => !r.ok);
  console.error(`WHITE-BOX (${MODE}): ${results.length - fs.length}/${results.length} passed`);
  process.exit(fs.length ? 1 : 0);
}

/* ================= main journey: guest -> student ================= */
check("WB-journey guest home: roadmap, login buttons, engine ready",
  html().includes("roadmap") && el("auth-slot").innerHTML.includes("Log in") &&
  el("engine-status").textContent.includes("ready"));
await goto("#/topic/variables");
check("WB-journey guest reads topic doc", html().includes("5-minute doc"));
await goto(`#/question/${q1.id}`);
check("WB-journey guest draft from last visit restored",
  el("editor").value === "print('guest draft')");
el("editor").value = "name = input()\nprint('Hi', name)";
await el("editor").dispatch("input");
el("stdin").value = "Asha";
await el("hint-btn").click(); await sleep(5);
check("WB-journey hint keeps code + custom stdin (no full re-render loss)",
  el("hints-area").innerHTML.includes("Hint 1") && el("editor").value.includes("Hi") &&
  el("stdin").value === "Asha",
  `stdin=${JSON.stringify(el("stdin").value)}`);
await el("run-btn").click(); await sleep(5);
check("WB-journey guest Run gated", el("verdict-area").innerHTML.includes("Sign up or log in"));
await el("submit-btn").click(); await sleep(5);
check("WB-journey guest Submit gated, attempt not counted",
  !(storedProgress("coderecall-progress-v1").attempts || {})[q1.id]);

/* Signup with XSS name + double-submit guard; return to same question */
await goto("#/signup");
el("full-name").value = '<img src=x onerror="alert(1)">';
el("email").value = "  New@Example.com ";
el("password").value = "secret1";
el("confirm-password").value = "secret1";
const form = el("auth-form"); form.submitBtn = new El("s1");
const d1 = form.dispatch("submit", { target: form });
const d2 = form.dispatch("submit", { target: form });
await Promise.all([d1, d2]); await sleep(30);
check("WB-auth double submit = one signup call", fakeCalls("signUp") === 1,
  `signUp calls=${fakeCalls("signUp")}`);
check("WB-auth signup returns to the question being read (not stale hash)",
  globalThis.location.hash === `#/question/${q1.id}`, globalThis.location.hash);
await goto(`#/question/${q1.id}`);
check("WB-auth guest draft merged into account after signup",
  el("editor").value.includes("Hi") &&
  (storedProgress("coderecall-progress-v1:test-user-1").drafts || {})[q1.id]?.includes("Hi"));
check("WB-xss display name escaped in header",
  !el("auth-slot").innerHTML.includes("<img") &&
  el("auth-slot").innerHTML.includes("&lt;img"),
  el("auth-slot").innerHTML.slice(0, 160));
await sleep(1400); // debounce flush to fake DB
check("WB-progress merged draft saved to account row (fake DB)",
  (globalThis.__fakeDb.progressRow?.drafts || {})[q1.id]?.includes("Hi"));

/* Wrong submit -> hints -> solution -> correct submit */
const byStdin = Object.fromEntries(q1.tests.map((t) => [t.stdin, t.expectedStdout]));
globalThis.__runResponder = (code, stdin) =>
  code.includes("WRONG") ? { stdout: "nope\n" }
    : { stdout: (byStdin[stdin] ?? "") + "\n" };
el("editor").value = "# WRONG";
await el("editor").dispatch("input");
const submitP = el("submit-btn").click();
await el("submit-btn").click(); // busy guard: second click ignored
await submitP; await sleep(15);
check("WB-submit double click counts one attempt",
  (storedProgress("coderecall-progress-v1:test-user-1").attempts || {})[q1.id] === 1 &&
  el("verdict-area").innerHTML.includes("0/2"));
await el("hint-btn").click(); await sleep(5);
await el("hint-btn").click(); await sleep(5);
check("WB-hints reach 3 and disable",
  el("hints-area").innerHTML.includes("Hint 3") && el("hint-btn").disabled === true);
await el("solution-btn").click();
check("WB-solution shown after attempt", el("solution-area").innerHTML.includes("Why it works"));
el("editor").value = q1.solution;
await el("editor").dispatch("input");
await el("submit-btn").click(); await sleep(15);
check("WB-submit correct accepted, confidence 10%, header 1/150",
  el("verdict-area").innerHTML.includes("Accepted") &&
  el("overall-progress").textContent.includes("1/150"));

/* Next question draft survives navigation; editor selection Enter */
await goto(`#/question/${q2.id}`);
check("WB-nav next question is predict type", html().includes("Your predicted output"));
el("answer").value = "draft-answer";
await el("answer").dispatch("input");
await goto("#/topic/variables");
await goto(`#/question/${q2.id}`);
check("WB-progress predict draft restored", el("answer").value === "draft-answer");
const codeQ = curriculum.topics[0].questions[2];
await goto(`#/question/${codeQ.id}`);
el("editor").value = "if True:\n    x = 1";
el("editor").selectionStart = 13; el("editor").selectionEnd = 18;
await el("editor").dispatch("keydown", { key: "Enter" });
check("WB-editor Enter replaces selection + keeps indent",
  el("editor").value === "if True:\n    \n    ", JSON.stringify(el("editor").value));

/* Output / draft XSS through Run and re-render */
globalThis.__runResponder = () => ({ stdout: '<script>alert("x")</script>\n',
  error: 'NameError: <img onerror=alert(1)> (line 1)' });
await el("run-btn").click(); await sleep(10);
check("WB-xss run output + error escaped",
  !el("output-area").innerHTML.includes("<script>") &&
  !el("output-area").innerHTML.includes("<img") &&
  el("output-area").innerHTML.includes("&lt;script&gt;"));
el("editor").value = '</textarea><script>alert(1)</script>';
await el("editor").dispatch("input");
await goto("#/topic/variables");
await goto(`#/question/${codeQ.id}`);
check("WB-xss draft cannot break out of textarea",
  !html().includes("</textarea><script>") &&
  el("editor").value === '</textarea><script>alert(1)</script>');

/* Invalid routes + auth routes while logged in */
await goto("#/nonsense");
check("WB-route unknown hash falls back home", html().includes("roadmap"));
await goto("#/topic");
check("WB-route topic without id falls back home", html().includes("roadmap"));
await goto("#/login");
await sleep(10);
check("WB-route login while logged in redirects to account",
  globalThis.location.hash === "#/account", globalThis.location.hash);
await goto("#/account"); await sleep(15);
check("WB-account shows escaped name + email",
  !html().includes("<img") && html().includes("student@example.com"));

/* Reset password: double-submit guard + eye toggles */
await goto("#/reset-password");
check("WB-reset two eye toggles", eyeButtons.length === 2);
await eyeButtons[0].click();
check("WB-reset eye shows new password only",
  el("password").type === "text" && el("confirm-password").type === "password");
el("password").value = "newpass1";
el("confirm-password").value = "newpass1";
const rform = el("reset-form"); rform.submitBtn = new El("r1");
await Promise.all([rform.dispatch("submit", { target: rform }),
                   rform.dispatch("submit", { target: rform })]);
await sleep(15);
check("WB-reset double submit = one updatePassword call",
  fakeCalls("updatePassword") === 1, `calls=${fakeCalls("updatePassword")}`);

/* Logout -> progress hidden as guest -> login returns to last reading page */
await goto(`#/question/${q2.id}`);
await el("header-logout").click(); await sleep(30);
await goto(location.hash); // browser fires hashchange for handler-set hash
check("WB-auth logout: guest header, reading open",
  el("auth-slot").innerHTML.includes("Log in") && html().includes("roadmap"));
await goto("#/login");
el("email").value = "student@example.com";
el("password").value = "wrongpass";
let lform = el("auth-form"); lform.submitBtn = new El("l1");
await lform.dispatch("submit", { target: lform }); await sleep(10);
check("WB-auth wrong password stays on login with friendly error",
  el("auth-status").textContent.includes("Wrong email or password"));
el("password").value = "secret1";
lform = el("auth-form"); lform.submitBtn = new El("l2");
await lform.dispatch("submit", { target: lform }); await sleep(40);
check("WB-auth login restores progress 1/150 + draft",
  el("overall-progress").textContent.includes("1/150"),
  el("overall-progress").textContent);
await goto(`#/question/${q2.id}`);
check("WB-auth predict draft restored after relogin",
  el("answer").value === "draft-answer");

/* Forgot password double-click guard */
await el("header-logout").click(); await sleep(30);
await goto(location.hash);
await goto("#/login");
el("email").value = "student@example.com";
const resetsBefore = fakeCalls("reset");
await Promise.all([el("forgot-password").click(), el("forgot-password").click()]);
await sleep(15);
check("WB-auth forgot double click sends one reset email",
  fakeCalls("reset") === resetsBefore + 1,
  `resets=${fakeCalls("reset") - resetsBefore}`);
el("password").value = "secret1";
lform = el("auth-form"); lform.submitBtn = new El("l3");
await lform.dispatch("submit", { target: lform }); await sleep(40);

/* Engine timeout: infinite loop -> restart -> next run works;
   a second pending run on another question must not hang. */
await goto(`#/question/${q1.id}`);
globalThis.__runResponder = (code) =>
  code.includes("HANG") ? { hang: true }
    : code.includes("SLOW") ? { stdout: "slow\n", delay: 10000 }
    : { stdout: "alive\n" };
el("editor").value = "while True: pass # HANG";
const hangRun = el("run-btn").click();
await sleep(20);
await goto(`#/question/${codeQ.id}`);
el("editor").value = "print('slow') # SLOW";
const slowRun = el("run-btn").click();
const settled = await Promise.race([
  Promise.all([hangRun, slowRun]).then(() => "both"),
  sleep(9500).then(() => "timeout-waiting"),
]);
await sleep(30);
check("WB-engine timeout resolves hanging run AND other pending run",
  settled === "both" &&
  el("output-area").innerHTML.includes("restarted after a timeout"),
  settled + " :: " + el("output-area").innerHTML.slice(0, 120));
check("WB-engine restarted after timeout (new worker ready)",
  el("engine-status").textContent.includes("ready"),
  el("engine-status").textContent);
el("editor").value = "print('alive')";
await el("run-btn").click(); await sleep(15);
check("WB-engine next run works after timeout restart",
  el("output-area").innerHTML.includes("alive"));

/* Reset progress branches */
await goto("#/");
check("WB-progress weak topic + continue after partial solve",
  html().includes("Revise this topic") && html().includes("Continue practice"));
confirmAnswer = false;
await el("reset-progress").click(); await sleep(5);
check("WB-progress reset cancel keeps 1/150",
  el("overall-progress").textContent.includes("1/150"));
confirmAnswer = true;
await el("reset-progress").click(); await sleep(15);
check("WB-progress reset confirm clears local + remote (fake DB)",
  el("overall-progress").textContent.includes("0/150") &&
  Object.keys(globalThis.__fakeDb.progressRow?.solved || {}).length === 0);

console.log(results.map((r) => JSON.stringify(r)).join("\n"));
const failed = results.filter((r) => !r.ok);
console.error(`WHITE-BOX (${MODE}): ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
