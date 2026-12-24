# A Python program with its libraries or a model

How to package for `ctx.program` a Python program with libraries (`numpy`, `torch`) or a model with its weights. It
belongs to `function-ctx.md`. Checked with TimesFM 2.5: 5904 files and 1.5 GB, 10 seconds or more per call
depending on how busy the Mac is.

## Build the package

Everything goes inside `app/programs/<name>/`: the interpreter, the libraries, the weights and `main.py`. Use a
relocatable Python (python-build-standalone, the one `uv` downloads): the system's, Homebrew's and a `venv` depend on
paths outside the package.

```sh
W=app/programs/forecast; mkdir -p $W
tar -xzf cpython-3.11-aarch64-apple-darwin-install_only_stripped.tar.gz -C $W --strip-components 1
uv pip install --python $W/bin/python3.11 --target $W/site --link-mode copy -r requirements.txt
rm -rf $W/include $W/share $W/lib/python3.11/{test,site-packages,config-3.11-darwin}
find $W -type d \( -name __pycache__ -o -name tests \) -prune -exec rm -rf {} +
find $W -type l -delete
```

- **Regular files only.** A link, symbolic or hard, is refused. Also remove what you do not use.
- **Names**: any a library uses, with spaces, signs and letters of any alphabet. Refused: `\`, `:`, control characters
  and those that reorder text. A file missing from `files` does not reach the program.
- **`function.json` weighs at most `definition_max_bytes`** of `app/limits.json`: with the default 1 MiB, about 8000
  files fit if you write it without indentation. Generate `files` with a script that walks the folder and computes
  each SHA-256, never by hand.

## Write `main.py`

```python file=app/programs/forecast/main.py
import json, os, sys
sys.path.insert(0, os.path.abspath("site"))  # the engine starts Python with -I -S -B
import numpy as np

data = json.load(sys.stdin)
json.dump({"mean": float(np.mean(data["series"]))}, sys.stdout)
```

- No other processes, no network unless declared (below), and it writes only in its output folder (below): load the weights from a folder
  of the package and turn off whatever downloads, compiles or caches (in TimesFM, `torch_compile=False`).
- Standard output carries one JSON value, up to `action_output_max_bytes` of `app/limits.json` (1 MiB by default).
  Libraries that print there break it: send their messages to `sys.stderr`.
- **If it fails**, the last lines of standard error, with the traceback, are in the run's log (as many as
  `action_log_max_lines`) and the error carries `exit_code` or `signal` in `details`. The action's keys appear replaced.
  You can also try it outside the engine, with the same command:

```sh
cd app/programs/forecast && echo '{"series":[1,2,3]}' | env -i ./bin/python3.11 -I -S -B -c \
  "exec(compile(open('main.py','rb').read(),'main.py','exec'))"
```

## Output files

For a spreadsheet, a PDF or an image, write the file in the folder of the `VILLAPPS_OUTPUT` variable (`tempfile` uses it
too) and answer its name:

```python file=app/programs/report/main.py
import json, os, sys
sys.path.insert(0, os.path.abspath("site"))
from openpyxl import Workbook

book = Workbook()
for row in json.load(sys.stdin)["rows"]:
    book.active.append(row)
book.save(os.path.join(os.environ["VILLAPPS_OUTPUT"], "report.xlsx"))
json.dump({"file": "report.xlsx"}, sys.stdout)
```

```js file=app/functions/monthly_report/main.js
export default async (ctx) => {
  const { file } = await ctx.program('report', { rows: ctx.input.rows })
  return ctx.files.attach({ file, screen: 'app.reports', field: 'sheet', values: { title: file } })
}
```

- The screen goes in `asks.writes` and the field must accept that format. The caller's permissions apply; without them
  nothing is published.
- Regular files only, no links, each up to `file_max_bytes`. The engine reads them in parts, so they do not count
  against `memory_mib`. The program stops if the machine's disk drops to 1 GiB free.
- Every program of the same run shares the folder, and it is removed when the run ends. What you do not attach is lost.

## Going out to the network

Declare `"network": true` in the program and the addresses in `asks.hosts`, with their port. It reaches those and no other:

```text
"asks": {
  "hosts": ["api.example.com:443"],
  "programs": { "prices": { "runtime": "python", "network": true, "executable": "bin/python3.11", "files": {} } }
}
```

- **Through the engine's proxy.** The program receives it with its credential in `HTTP_PROXY`, `HTTPS_PROXY` and
  `ALL_PROXY`; a direct connection is refused. `urllib`, `requests`, `httpx` and the `fetch` of Node 24 read them on their
  own. Another library may need you to pass it the proxy.
- **Rules of `ctx.http`** (`function-http.md`): exact host and port, a private address only written as an IP, and each
  redirection is checked: add the address it leads to as well.
- **Certificates.** It does not see the system's: include `certifi` in the package. `requests` and `httpx` use it on their
  own; with `urllib`, pass `context=ssl.create_default_context(cafile=certifi.where())`.
- **Keys.** `ctx.secret` does not work here: the program gets a marker, not the key. Whatever needs it, ask for it with
  `ctx.http` and pass the result on.
- **If it does not connect**, the run's log gives each destination and why it was refused.

## Memory, time and approval

- **Memory.** `memory_mib` of `app/limits.json` covers the peak of the program plus the JavaScript interpreter. While
  loading, weights may count twice: TimesFM, with 0.9 GB of weights, reaches 2 GB; ask for 3072. The machine allows
  half of its physical memory unless its operator sets another `memory_mib` in `data/limits.json` of the engine folder.
- **Size and time.** The whole package fits in `file_max_bytes` (2047 MiB with no profile). Each call clones it (on a
  disk that cannot clone, copies it), checks its hashes and loads the model again: send every series in one call. The
  60 seconds of an action with no profile may fall short: raise `action_timeout_seconds`.
- **Approval.** Read the `hash` with `listFunctions`; there you see up to 20 files per program and the count in
  `files_total`. Prepare `approveFunction` with that `hash`. The owner sees every file and the permissions in their inbox
  and confirms.
