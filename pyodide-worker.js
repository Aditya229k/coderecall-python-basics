/* CodeRecall Pyodide worker.
   Runs learner Python code safely inside the browser (WebAssembly),
   never on a server. The main thread terminates this worker on timeout,
   so an infinite loop cannot freeze the page. */

const PYODIDE_VERSION = "v0.26.4";
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;

let pyodide = null;
let loading = null;

async function loadEngine() {
  if (pyodide) return pyodide;
  if (!loading) {
    loading = (async () => {
      importScripts(PYODIDE_URL + "pyodide.js");
      pyodide = await loadPyodide({ indexURL: PYODIDE_URL });
      pyodide.runPython(RUNNER); // define _coderecall_run once, reuse every run
      return pyodide;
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
        text = text[:20000] + "\n... output truncated (too large)"
    return json.dumps({"stdout": text, "error": error})
`;

self.onmessage = async (event) => {
  const msg = event.data;

  if (msg.type === "init") {
    try {
      await loadEngine();
      self.postMessage({ type: "ready" });
    } catch (err) {
      loading = null;
      self.postMessage({
        type: "load-error",
        error: "Python engine could not load. Check your internet connection and retry.",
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
        error: "Python engine error: " + (err && err.message ? err.message : String(err)),
      });
    }
  }
};
