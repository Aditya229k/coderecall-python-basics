# CodeRecall — Architecture

## Product principle

Short doc first, practice immediately after. Every topic is a 5-minute read followed by 10 easy questions. The goal is confidence, not DSA difficulty.

## MVP (current)

- 15-topic roadmap, first 5 topics playable, 50 questions
- Each topic: simple-English doc (meaning, syntax, examples, common mistakes, 5-line revision)
- Editor with custom stdin, Run, Submit against visible + hidden test cases
- 3 progressive hints; solution unlocks after the first submit attempt; explanation after solving
- Progress, attempts, drafts and per-topic confidence % are saved
- Dashboard: overall progress, topic confidence, continue where you left off, weak-topic suggestion, reset
- Sign up / Log in with email + password via Supabase Auth
- Without login, learners can read docs and questions; Run and Submit stay locked
- Signed-in progress and submissions are stored in PostgreSQL

## Safe code execution

User code is never executed on our server.

- **Python:** Pyodide (CPython compiled to WebAssembly) runs in the learner's browser inside a Web Worker, with a timeout so an infinite loop cannot freeze the page. `input()` is served from the provided stdin.
- **Other languages (later):** Judge0 runs each submission in an isolated sandbox with CPU/memory limits, hosted or self-hosted.

## Planned production stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js + TypeScript + Tailwind CSS | Fast pages, good SEO for topic docs, easy deployment |
| Code editor | Monaco Editor | VS Code-like editing experience |
| Backend | FastAPI (Python) | Simple APIs, same language as the content, good for future AI hints |
| Database & Auth | PostgreSQL + Supabase | Real SQL database, login and storage in one place |
| Python execution | Pyodide in browser | Free, safe, no server execution cost |
| Other languages | Judge0 | Sandboxed execution for Java, C++, JavaScript, etc. |
| Hosting | Vercel + Render | Free tiers to start, upgrade when real users arrive |

## Data model (planned)

- `auth.users` — Supabase Auth accounts (email + password)
- `profiles` — email, name, avatar
- `topics` — language, title, order, doc content
- `questions` — topic, type (predict / debug / code / mini-task), statement, starter code, hints, solution, explanation
- `test_cases` — question, stdin, expected stdout, visible or hidden
- `submissions` — user, question, code, result, tests passed, timestamp
- `user_progress` — solved, attempts, drafts, hints used
- `progress` — user, topic, solved count, confidence %, last practised, next revision date

## Confidence and revision

Confidence per topic is based on solved questions, attempts and recency. Weak topics are suggested first. Revision is scheduled after 1, 3 and 7 days so a refreshed language is not forgotten again.

## Deployment plan

1. GitHub repository as the single source of truth
2. Supabase project for PostgreSQL and Auth
3. Frontend on Vercel, FastAPI backend on Render
4. Custom domain with HTTPS
5. Analytics and Search Console
6. Beta with 20–50 students, fix weak questions, then open publicly

Free tiers have limits (database pausing, backend cold starts), so paid tiers are added only when real usage needs them.
