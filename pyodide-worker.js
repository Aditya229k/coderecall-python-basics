/* CodeRecall Pyodide worker.
   Runs learner Python code safely inside the browser (WebAssembly),
   never on a server. The main thread terminates this worker on timeout,
   so an infinite loop cannot freeze the page.

   Engine loading tries more than one CDN: if the first CDN is blocked,
   slow or down on the learner's network, the next one is tried before
   giving up. Both serve the exact same Pyodide version. */

const PYODIDE_VERSION = "0.26.4";
const PYODIDE_CDNS = [
  { name: "jsDelivr", base: `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/` },
  { name: "unpkg", base: `https://unpkg.com/pyodide@${PYODIDE_VERSION}/` },
];

let pyodide = null;
let loading = null;
let loadedFrom = null;

async function loadFromCdn(cdn) {
  // importScripts (re)defines the global loadPyodide from this CDN. If a
  // previous CDN's script loaded but its loadPyodide() then failed (e.g.
  // the .wasm download was blocked), importing the next CDN's script
  // replaces that global, so the retry below uses the new CDN cleanly.
  importScripts(cdn.base + "pyodide.js");
  if (typeof loadPyodide !== "function") {
    throw new Error("pyodide.js loaded but loadPyodide is missing");
  }
  const py = await loadPyodide({ indexURL: cdn.base });
  py.runPython(RUNNER); // define _coderecall_run once, reuse every run
  return py;
}

async function loadEngine() {
  if (pyodide) return pyodide;
  if (!loading) {
    loading = (async () => {
      const failures = [];
      for (const cdn of PYODIDE_CDNS) {
        try {
          pyodide = await loadFromCdn(cdn);
          loadedFrom = cdn.name;
          return pyodide;
        } catch (err) {
          const reason = err && err.message ? err.message : String(err);
          failures.push(`${cdn.name}: ${reason}`);
        }
      }
      loading = null; // allow a later init in this worker to try again
      throw new Error(
        "Python engine could not load from any CDN. Check your internet " +
        "connection and press Retry. (" + failures.join("; ").slice(0, 300) + ")"
      );
    })();
  }
  return loading;
}

// Runner defined ONCE when the engine loads, then called for every run
// (faster warm runs than re-parsing a wrapper each time). input() is served
// from the provided stdin lines (prompts are not printed, matching how
// judges feed input), stdout is captured, and errors are reported as a
// friendly one-line message.
const RUNNER = `
import sys, io, json, traceback

def _coderecall_run(user_code, user_stdin):
    lines = user_stdin.splitlines()
    index = [0]
    def fake_input(prompt=""):
        if index[0] >= len(lines):
            raise EOFError("No more input. Add the needed lines in the Input box.")
        value = lines[index[0]]
        index[0] += 1
        return value
    out = io.StringIO()
    old_stdout, old_stderr = sys.stdout, sys.stderr
    sys.stdout = out
    sys.stderr = out
    error = ""
    try:
        exec(compile(user_code, "<your code>", "exec"),
             {"__name__": "__main__", "input": fake_input})
    except BaseException as exc:
        if isinstance(exc, SyntaxError):
            error = f"SyntaxError: {exc.msg} (line {exc.lineno})"
        else:
            tb = [f for f in traceback.extract_tb(exc.__traceback__)
                  if f.filename == "<your code>"]
            line = tb[-1].lineno if tb else "?"
            error = f"{type(exc).__name__}: {exc} (line {line})"
    finally:
        sys.stdout = old_stdout
        sys.stderr = old_stderr
    text = out.getvalue()
    if len(text) > 20000:
        text = text[:20000] + "\\n... output truncated (too large)"
    return json.dumps({"stdout": text, "error": error})
`;

self.onmessage = async (event) => {
  const msg = event.data;

  if (msg.type === "init") {
    try {
      await loadEngine();
      self.postMessage({ type: "ready", cdn: loadedFrom });
    } catch (err) {
      self.postMessage({
        type: "load-error",
        error: err && err.message ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "run") {
    try {
      const py = await loadEngine();
      const run = py.globals.get("_coderecall_run");
      const result = JSON.parse(run(msg.code, msg.stdin || ""));
      self.postMessage({ type: "result", id: msg.id, stdout: result.stdout, error: result.error });
    } catch (err) {
      self.postMessage({
        type: "result",
        id: msg.id,
        stdout: "",
        error: err && err.message ? err.message : String(err),
      });
    }
  }
};
