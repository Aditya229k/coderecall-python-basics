/* Pyodide worker CDN-fallback tests (no browser / no network).
   Runs pyodide-worker.js in a vm with stubbed importScripts/loadPyodide
   to prove: jsDelivr first, unpkg fallback, second attempt still works
   after the first CDN's script loaded but loadPyodide failed, and the
   total-failure message carries both real reasons.
   Run: node scripts/worker_tests.mjs */
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../pyodide-worker.js", import.meta.url), "utf8");
const results = [];
function check(name, ok, evidence = "") {
  results.push({ name, ok: Boolean(ok), evidence: String(evidence).slice(0, 200) });
}

async function runWorker({ jsdelivr, unpkg, messages: extra = [] }) {
  const messages = [];
  const attempts = [];
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
  };
  sandbox.self = sandbox;
  sandbox.postMessage = (msg) => messages.push(msg);
  sandbox.importScripts = (url) => {
    const cdn = url.includes("jsdelivr") ? "jsDelivr" : "unpkg";
    attempts.push(cdn);
    const behaviour = cdn === "jsDelivr" ? jsdelivr : unpkg;
    if (behaviour === "script-fail") throw new Error(`${cdn} script blocked`);
    sandbox.loadPyodide = async () => {
      if (behaviour === "load-fail") throw new Error(`${cdn} wasm blocked`);
      return {
        runPython(src) { sandbox.__runnerSrc = src; },
        globals: { get: () => (code, stdin) => JSON.stringify(
          { stdout: "ran:" + stdin + "\n", error: "" }) },
      };
    };
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  await sandbox.self.onmessage({ data: { type: "init" } });
  for (const msg of extra) await sandbox.self.onmessage({ data: msg });
  return { messages, attempts, runnerSrc: sandbox.__runnerSrc || "" };
}

let r = await runWorker({ jsdelivr: "ok", unpkg: "ok" });
check("worker: jsDelivr tried first and used when it works",
  r.attempts.join(",") === "jsDelivr" &&
  r.messages[0].type === "ready" && r.messages[0].cdn === "jsDelivr",
  JSON.stringify(r));

r = await runWorker({ jsdelivr: "script-fail", unpkg: "ok" });
check("worker: falls back to unpkg when jsDelivr script fails",
  r.attempts.join(",") === "jsDelivr,unpkg" &&
  r.messages[0].type === "ready" && r.messages[0].cdn === "unpkg",
  JSON.stringify(r));

r = await runWorker({ jsdelivr: "load-fail", unpkg: "ok" });
check("worker: fallback works after first loadPyodide failed",
  r.attempts.join(",") === "jsDelivr,unpkg" &&
  r.messages[0].type === "ready" && r.messages[0].cdn === "unpkg",
  JSON.stringify(r));

r = await runWorker({ jsdelivr: "script-fail", unpkg: "load-fail" });
check("worker: total failure reports both real reasons",
  r.messages[0].type === "load-error" &&
  r.messages[0].error.includes("jsDelivr: jsDelivr script blocked") &&
  r.messages[0].error.includes("unpkg: unpkg wasm blocked"),
  JSON.stringify(r.messages));

/* White-box branches beyond CDN fallback */
r = await runWorker({ jsdelivr: "ok", unpkg: "ok",
  messages: [{ type: "init" }, { type: "mystery" },
             { type: "run", id: 7, code: "print(1)", stdin: "Asha" }] });
check("worker: init twice idempotent, unknown msg ignored, run replies",
  r.attempts.join(",") === "jsDelivr" &&
  r.messages.filter((m) => m.type === "ready").length === 2 &&
  r.messages.some((m) => m.type === "result" && m.id === 7 && m.stdout === "ran:Asha\n"),
  JSON.stringify(r.messages));
check("worker: RUNNER template keeps literal \\n (2027-01-01 regression)",
  r.runnerSrc.includes('"\\n... output truncated') &&
  !r.runnerSrc.includes('"\n... output truncated'),
  JSON.stringify(r.runnerSrc.slice(r.runnerSrc.indexOf("truncated") - 40,
    r.runnerSrc.indexOf("truncated") + 20)));

r = await runWorker({ jsdelivr: "script-fail", unpkg: "load-fail",
  messages: [{ type: "run", id: 9, code: "print(1)", stdin: "" }] });
check("worker: run after total load failure retries and reports error",
  r.attempts.join(",") === "jsDelivr,unpkg,jsDelivr,unpkg" &&
  r.messages.some((m) => m.type === "result" && m.id === 9 &&
    m.error.includes("could not load from any CDN")),
  JSON.stringify(r.messages));

console.log(results.map((x) => JSON.stringify(x)).join("\n"));
const failed = results.filter((x) => !x.ok);
console.error(`WORKER TESTS: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
