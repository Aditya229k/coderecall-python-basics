# CodeRecall — Python Basics

**Forgot Python? Recall it in 7 days.**

CodeRecall is an easy, LeetCode-style practice website for programming-language basics. It is built for students and professionals who learned a language once, forgot parts of it, and want their confidence back without watching long tutorials.

No tough DSA. Only basics, practised properly.

## How it works

For every topic, a learner gets:

1. A **5-minute simple doc** — meaning, syntax, examples, common mistakes and a 5-line revision summary
2. **10 practice questions** — predict the output, fix the bug, write small code and one real-life mini task
3. A code editor with **Run** and **Submit** (sign up required)
4. Visible + hidden **test cases**, progressive hints, solution after the first attempt, and an explanation
5. **Confidence score** per topic, saved progress, and revision of weak topics
6. **Sign up / Log in** with email + password. Without an account, learners can still read docs and questions.

## Run it locally (VS Code / Cursor)

No build step and no npm install needed — it is plain HTML/CSS/JS.

1. Open this folder in **VS Code** or **Cursor** (`File → Open Folder`).
2. Open a terminal in the editor (`` Ctrl + ` ``) and run:

   ```bash
   python -m http.server 8000
   ```

   On some systems the command is `python3 -m http.server 8000`.
3. Open **http://localhost:8000** in your browser.

Alternatively, install the **Live Server** extension in VS Code/Cursor, right-click
`index.html`, and choose **Open with Live Server**.

Notes:

- An internet connection is needed the first time you press **Run**, because the
  Python engine (Pyodide) loads from a CDN (jsDelivr, with unpkg as automatic
  fallback). After that it is cached by the browser.
- If the header says **"Python engine: failed to load"**: check your internet,
  open any question and press **Retry Python engine** (the button appears
  automatically; the site also retries once by itself). The message shows the
  real reason. Always open the site via **http://localhost:8000**, never as a
  `file://` page, and hard-refresh with **Ctrl+F5** after updating the code.
- After login, progress and confidence are saved in PostgreSQL (Supabase) and also kept in the browser.
- Without login, learners can read docs and questions. Run and Submit stay locked.
- Do not open `index.html` directly as a file (`file://...`) — browsers block
  loading `data/curriculum.json` that way. Always use the local server above.

### Project structure

```text
index.html               Page shell
styles.css               All styling (mobile responsive, dark editor)
app.js                   Roadmap, docs, editor, Run/Submit, progress
pyodide-worker.js        Runs Python safely in the browser (Web Worker)
js/config.js             Supabase URL and anon key
js/auth/                 Sign up, log in, email + password
js/db/                   Profiles, progress, and submissions in PostgreSQL
js/lib/supabase-client.js Shared Supabase browser client
supabase/schema.sql      Tables and Row Level Security
data/curriculum.json     15 topics, all playable, 150 questions
scripts/verify_questions.py  Checks every solution against its test cases
docs/curriculum.md       Full 150-question curriculum
docs/architecture.md     Production architecture plan
docs/auth-setup.md       Supabase Auth, email + password login
docs/test-cases.md       138 test cases, UX audit, performance + load results
scripts/load_test.py     Concurrent-user load test (stdlib only)
vercel.json              Vercel build command, cache + security headers
scripts/generate-config.mjs  Writes js/config.js from env vars at build time
```

### Sign up and login

Reading stays open without an account. **Run** and **Submit** need sign up.

1. Create a free [Supabase](https://supabase.com) project.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Paste the Project URL and publishable key into `js/config.js`.
4. Set up email + password login as described in [docs/auth-setup.md](docs/auth-setup.md).

Learners sign up with email + password, then log in later with the same email and password. Progress is stored in PostgreSQL for that account.

### Testing

Full test plan (138 cases: UX, auth, compiler, performance, load/load-balancer)
and the user-friendliness audit are in [docs/test-cases.md](docs/test-cases.md).
Executed results for every case (pass/fail/blocked/manual with evidence) are in
[docs/test-results.md](docs/test-results.md). White-box front-end user journeys
(guest → signup → solve → logout → login, engine recovery/timeout, corrupt
storage, XSS/escaping audit) are in
[docs/white-box-test-report.md](docs/white-box-test-report.md) and run as part
of `run_all_tests.py` (`scripts/white_box_tests.mjs`, 49 checks).

```bash
python scripts/run_all_tests.py --write-results  # everything automatable + report
python scripts/verify_questions.py   # all 150 solutions vs test cases
python -m http.server 8000           # terminal 1
python scripts/load_test.py          # terminal 2: 50/100/200 concurrent users
```

`verify_questions.py` expected output ends with
`ALL PASS: 150/150 questions verified`. The load test is stdlib-only and can
also target the deployed site: `python scripts/load_test.py --url https://...`.
Note: the Python compiler (Pyodide) runs in each student's browser, so there
is no server compile load; production load balancing is the CDN edge layer.

## Deploy on Vercel

The site is static, so Vercel serves it from its CDN edge (that CDN layer is
also the load balancer — the Python compiler runs in each student's browser,
so there is no server compile load).

1. Push this repo to GitHub (already done:
   `Aditya229k/coderecall-python-basics`).
2. In [Vercel](https://vercel.com): **Add New → Project → Import** the GitHub
   repo. Framework preset: **Other**. Build command and output directory are
   read automatically from `vercel.json`
   (`node scripts/generate-config.mjs`, output `.`) — do not override them.
3. Add environment variables (**Project → Settings → Environment Variables**,
   for Production and Preview):
   - `SUPABASE_URL` — your Supabase Project URL
   - `SUPABASE_ANON_KEY` — your Supabase publishable/anon key

   Get both from Supabase dashboard → **Project Settings → API Keys**.
   The publishable/anon key is safe in the browser (Row Level Security
   protects the data). **Never** use the service-role/secret key here.
4. Deploy (or **Redeploy** if you added the variables after the first deploy —
   env vars only apply to new deployments).

Why the build step exists: `js/config.js` is gitignored (real values stay on
your PC), but the app imports it. `scripts/generate-config.mjs` writes it at
build time from the env vars above. If the variables are missing, the deploy
still succeeds with a placeholder config — the site loads and login shows
"not connected yet" until you add the variables and redeploy. Local
development is unchanged: your existing `js/config.js` is never overwritten
unless the env vars are set.

5. After the first deploy, in Supabase → **Authentication → URL
   Configuration**:
   - **Site URL:** `https://<your-vercel-domain>`
   - **Redirect URLs:** add `https://<your-vercel-domain>/**`
     (keep the `http://localhost:8000` entries for local testing)

   This makes forgot-password reset links return to the deployed site.
6. Every later `git push` to `main` auto-deploys. Custom domain can be added
   in Vercel → Project → Settings → Domains; update the Supabase URLs again
   if you do.

## Current status

MVP is built and being tested:

- Full 15-topic Python Basics roadmap
- All 15 topics fully playable: Variables to OOP Basics
- 150 practice questions with test cases, hints and solutions
- Python runs safely in the browser with Pyodide in a Web Worker (never on the server)
- Sign up / Log in with email + password (Supabase Auth)
- Run and Submit require a signed-in account; reading stays open
- Progress, attempts, drafts and per-topic confidence are saved

The full approved curriculum is in [docs/curriculum.md](docs/curriculum.md), and the planned production architecture is in [docs/architecture.md](docs/architecture.md).

## Planned production stack

- **Frontend:** Next.js + TypeScript + Tailwind CSS, Monaco Editor
- **Backend:** FastAPI (Python)
- **Database & Auth:** PostgreSQL with Supabase
- **Python execution:** Pyodide in the browser; Judge0 later for other languages
- **Hosting:** Vercel (frontend) + Render (backend)

## Roadmap

- [x] Python Basics curriculum: 15 topics, 150 questions
- [x] MVP: first 5 topics, 50 questions, editor, Run/Submit, test cases, confidence tracking
- [x] Topics 6–15 playable (100 more questions, 150 total)
- [x] Vercel deployment setup (env-based config generation)
- [ ] Public deployment with custom domain
- [ ] Accounts, streaks and 1/3/7-day spaced revision
- [ ] More languages: JavaScript, Java, C++

## Why this exists

Most platforms teach a language with long tutorials, or test you with hard DSA. There is very little for the person in the middle: *"I know Python, I just forgot it."* CodeRecall is for that person — read for 5 minutes, practise 10 questions, get your confidence back.
