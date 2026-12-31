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
6. **Sign up / Log in** with Google or Gmail OTP. Without an account, learners can still read docs and questions.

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
  Python engine (Pyodide) loads from a CDN. After that it is cached by the browser.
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
js/auth/                 Sign up, log in, Google and Gmail OTP
js/db/                   Profiles, progress, and submissions in PostgreSQL
js/lib/supabase-client.js Shared Supabase browser client
supabase/schema.sql      Tables and Row Level Security
data/curriculum.json     15 topics; first 5 playable with 50 questions
scripts/verify_questions.py  Checks every solution against its test cases
docs/curriculum.md       Full 150-question curriculum
docs/architecture.md     Production architecture plan
docs/auth-setup.md       Supabase Auth, Google and Gmail OTP
```

### Sign up and login

Reading stays open without an account. **Run** and **Submit** need sign up.

1. Create a free [Supabase](https://supabase.com) project.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Paste the Project URL and publishable key into `js/config.js`.
4. Enable Google, Gmail OTP, and Phone OTP as described in [docs/auth-setup.md](docs/auth-setup.md).

Learners can sign up with Google or Gmail, then log in later with the same method. Progress is stored in PostgreSQL for that account.

### Verify the questions

```bash
python scripts/verify_questions.py
```

This runs every solution against its test cases and checks predict-output
answers. Expected output ends with `ALL PASS: 50/50 questions verified`.

## Current status

MVP is built and being tested:

- Full 15-topic Python Basics roadmap
- First 5 topics fully playable: Variables/Input/Output, Data Types & Type Conversion, Operators, Conditions, Loops
- 50 practice questions with test cases, hints and solutions
- Python runs safely in the browser with Pyodide in a Web Worker (never on the server)
- Sign up / Log in with Google or Gmail OTP (Supabase Auth)
- Run and Submit require a signed-in account; reading stays open
- Progress, attempts, drafts and per-topic confidence are saved

Topics 6–15 (Strings to OOP Basics) are next. The full approved curriculum is in [docs/curriculum.md](docs/curriculum.md), and the planned production architecture is in [docs/architecture.md](docs/architecture.md).

## Planned production stack

- **Frontend:** Next.js + TypeScript + Tailwind CSS, Monaco Editor
- **Backend:** FastAPI (Python)
- **Database & Auth:** PostgreSQL with Supabase
- **Python execution:** Pyodide in the browser; Judge0 later for other languages
- **Hosting:** Vercel (frontend) + Render (backend)

## Roadmap

- [x] Python Basics curriculum: 15 topics, 150 questions
- [x] MVP: first 5 topics, 50 questions, editor, Run/Submit, test cases, confidence tracking
- [ ] Topics 6–15 playable (100 more questions)
- [ ] Public deployment with custom domain
- [ ] Accounts, streaks and 1/3/7-day spaced revision
- [ ] More languages: JavaScript, Java, C++

## Why this exists

Most platforms teach a language with long tutorials, or test you with hard DSA. There is very little for the person in the middle: *"I know Python, I just forgot it."* CodeRecall is for that person — read for 5 minutes, practise 10 questions, get your confidence back.
