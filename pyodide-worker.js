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
      return pyodide;
    })();
  }
  return loading;
}

// Wrapper executed for every run. input() is served from the provided stdin
// lines (prompts are not printed, matching how judges feed input), stdout is
// captured, and errors are reported as a friendly one-line message.
const WRAPPER = `
import sys, io, json, traceback

_lines = USER_STDIN.splitlines()
_index = [0]

def _fake_input(prompt=""):
    if _index[0] >= len(_lines):
        raise EOFError("No more input. Add the needed lines in the Input box.")
    value = _lines[_index[0]]
    _index[0] += 1
    return value

_out = io.StringIO()
_old_stdout = sys.stdout
sys.stdout = _out
_error = ""
try:
    exec(compile(USER_CODE, "<your code>", "exec"),
         {"__name__": "__main__", "input": _fake_input})
except BaseException as exc:
    if isinstance(exc, SyntaxError):
        _error = f"SyntaxError: {exc.msg} (line {exc.lineno})"
    else:
        _tb = [f for f in traceback.extract_tb(exc.__traceback__)
               if f.filename == "<your code>"]
        _line = _tb[-1].lineno if _tb else "?"
        _error = f"{type(exc).__name__}: {exc} (line {_line})"
finally:
    sys.stdout = _old_stdout

RESULT_JSON = json.dumps({"stdout": _out.getvalue(), "error": _error})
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
      py.globals.set("USER_CODE", msg.code);
      py.globals.set("USER_STDIN", msg.stdin || "");
      py.runPython(WRAPPER);
      const result = JSON.parse(py.globals.get("RESULT_JSON"));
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
