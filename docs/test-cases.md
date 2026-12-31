# CodeRecall — Test Cases, UX Audit, Performance & Load Report

Total test cases: **138** across 11 areas. Priority: P0 = must pass before launch, P1 = should pass, P2 = nice to verify.

## Honest user-friendliness verdict

**Verdict: Yes, user-friendly for a first-time student — about 8/10 for an MVP.**
A new student understands the offer in seconds (hero + 3 steps), every topic
starts with a short doc before questions, hints/solution/confidence keep them
moving, and errors are in simple English with line numbers.

### Top strengths
- Clear promise and roadmap: 15 topics, confidence % per topic, weak-topic suggestion.
- Reading is open without account; only Run/Submit needs login, and the gate explains why.
- Editor feels like coding: line numbers, Tab, auto-indent, draft auto-save, Ctrl+Enter run.
- Friendly compiler errors (SyntaxError + line, time-limit message) instead of raw tracebacks.
- Mobile layout stacks cleanly; password eye toggles; session persists.

### Top issues found (severity) and status
| # | Issue | Severity | Status |
|---|-------|----------|--------|
| 1 | Auth (Supabase CDN) loading could block the whole roadmap render | High | **Fixed**: roadmap renders first, auth loads in background |
| 2 | First Run wait if engine not warmed; Submit said only "Checking…" during engine load | High | **Fixed**: idle preload + question-page warm + clear loading text |
| 3 | Run and Submit could be clicked during each other | Medium | **Fixed**: shared busy guard disables both |
| 4 | After infinite-loop timeout, next Run paid full engine reload | Medium | **Fixed**: engine restarts in background immediately |
| 5 | No visible keyboard focus rings; verdict/status not announced to screen readers | Medium | **Fixed**: focus-visible styles + aria-live |
| 6 | iOS auto-zoom on editor/auth inputs; small eye tap target | Medium | **Fixed**: 16px inputs on mobile, 40px eye target |
| 7 | Draft typing could write to Supabase every 250ms | Medium | **Fixed**: debounce raised to 1.2s |
| 8 | Hero did not say Run/Submit needs an account | Low | **Fixed**: note under Start button |
| 9 | No syntax highlighting in editor (plain textarea) | Medium | Recommendation: Monaco editor in production build |
| 10 | Hidden tests + solutions are inspectable in client data | Medium | Accepted for practice; needs server judging for exams |
| 11 | No search/filter, streaks, or spaced revision yet | Low | Roadmap item |
| 12 | curriculum.json 239 KB uncompressed | Low | Production CDN gzip/brotli brings it to ~40 KB |

## How to run the automated tests

```bash
python scripts/verify_questions.py     # all 150 solutions vs test cases
python -m http.server 8000             # terminal 1: serve the site
python scripts/load_test.py            # terminal 2: 50/100/200 concurrent users
python scripts/load_test.py --url https://your-deployed-site --levels 100,500,1000
```

## Measured results (2026-12-31, this machine, local server)

Measured = actually run here. Targets/manual = to verify in browser/production.

| Check | Result | Type |
|-------|--------|------|
| verify_questions.py | **ALL PASS 150/150** (every topic 10/10) | Measured |
| node --check (app, worker, auth, db, lib) | All OK | Measured |
| index.html | 1,144 B, avg 8.4 ms local | Measured |
| styles.css | 13,966 B, avg 0.9 ms local | Measured |
| app.js | 27,729 B, avg 0.9 ms local | Measured |
| data/curriculum.json | 239,048 B raw / 40,124 B gzip, avg 1.3 ms local | Measured |
| Load 50 users x4 req | 200/200 success, 82 req/s, avg 271 ms, p50 20 ms, p95 1,529 ms | Measured (local dev server) |
| Load 100 users x4 req | 400/400 success, 152 req/s, avg 243 ms, p50 26 ms, p95 1,222 ms | Measured (local dev server) |
| Load 200 users x4 req | 800/800 success, 259 req/s, avg 259 ms, p50 29 ms, p95 1,269 ms | Measured (local dev server) |
| Cold first Run / warm Run / Submit timing | Targets in section J; verify in real browser (Pyodide CDN) | Manual |
| Auth flows against live Supabase | Manual checklist section E/F | Manual |

Local p95 (~1.3s) is the Python dev server + 239 KB JSON x hundreds of
simultaneous downloads on one machine — it is **not** production behaviour.
Production static hosting (Vercel/Cloudflare) serves these files from edge
cache with gzip/brotli; re-run `load_test.py --url <deployed>` to measure that.

## Load balancer — honest architecture note

There is **no load balancer in the current local setup**, and none is needed
for the compiler: Pyodide runs Python inside **each student's own browser**,
so 10,000 students compiling = 10,000 browsers doing the work, zero server
compile load. The only shared services are:

1. **Static files** (HTML/CSS/JS/curriculum.json) — in production these sit
   behind the Vercel/Cloudflare CDN, whose anycast load balancer sends each
   user to the nearest edge cache. That is the load-balancer layer to test
   (section K) once deployed.
2. **Supabase** (Auth + PostgreSQL) — managed service with its own pooling
   (Supavisor) and rate limits; our writes are small and debounced.

Production targets: p95 asset < 500 ms at 1,000 concurrent users, cache hit
ratio > 95%, error rate < 0.1%, auth success > 99% within Supabase limits.

## Compiler speed — what was done

- Engine **preloads in background** when the browser is idle on the roadmap,
  and immediately when a question page opens, so first Run feels instant.
- `preconnect` to the Pyodide CDN in index.html.
- Worker stays **warm** between Run/Submit; the Python runner function is
  compiled once and reused instead of re-parsing a wrapper every run.
- Clear states: "Loading Python engine…" vs "Running…" vs "Checking your tests…".
- Double-run prevented (Run/Submit disable each other).
- 8-second timeout kills infinite loops and **restarts the engine in the
  background** so the next Run is warm again.


## A. Roadmap, topics and docs loading (12 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| A01 | Open home page first time (guest) | Hero, 3 steps, Start practice, dashboard and all 15 topic cards load; no blank screen | P0 |
| A02 | Count roadmap topics/questions | 15 topics, 150 questions, every topic badge 'Playable · 10 questions' | P0 |
| A03 | Open each of the 15 topics one by one | Doc loads: meaning, syntax, 2 examples with output, common mistakes, 5-line revision, 10 question rows | P0 |
| A04 | Doc example outputs are correct | Every example output matches running its code (spot-check all topics) | P0 |
| A05 | Open invalid topic URL #/topic/xyz | Friendly 'Topic not available yet' + back link, no crash | P1 |
| A06 | Open invalid question URL #/question/xyz | Friendly 'Question not found' + back link | P1 |
| A07 | Refresh page on topic/question URL | Same page reloads (hash routing), progress intact | P0 |
| A08 | Browser Back/Forward between roadmap-topic-question | Navigation works, editor draft not lost | P1 |
| A09 | Curriculum JSON fails to load (rename file / file:// open) | Clear error panel with local-server instructions, not a blank page | P0 |
| A10 | Slow network (DevTools Slow 4G) first load | Loading text shows, then roadmap; auth loading does not block roadmap | P1 |
| A11 | Start/Continue button with 0 solved | Goes to first unsolved question | P1 |
| A12 | Start/Continue after solving some | Goes to first unsolved question, label 'Continue' | P1 |

## B. Question types and editor (14 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| B01 | Open a Coding question | Statement, example input/output, starter code, stdin prefilled with example input | P0 |
| B02 | Open a Predict-output question | Code snippet shown, answer box, no Run button, Submit only | P0 |
| B03 | Open a Fix-the-bug question | Buggy starter code shown; fixing it passes tests | P0 |
| B04 | Open a Mini-task question (each topic Q10) | Real-life statement, solvable with topic concepts only | P1 |
| B05 | Type code, press Tab | 4 spaces inserted, focus stays in editor | P1 |
| B06 | Press Enter after a line ending with ':' | New line auto-indented one level | P1 |
| B07 | Line numbers with 1, 10, 50 lines | Numbers match lines and scroll with editor | P1 |
| B08 | Type draft, leave question, come back | Draft restored exactly (also after page refresh) | P0 |
| B09 | Reset code button | Starter code restored, draft updated | P1 |
| B10 | Ctrl+Enter in editor | Code runs (same as Run button) | P2 |
| B11 | Very long line / long code (200 lines) | Editor scrolls, page layout does not break | P2 |
| B12 | Paste code with tabs from another editor | Pastes, runs or shows clear IndentationError with line number | P2 |
| B13 | Predict answer with extra blank line at end | Accepted (trailing blank lines ignored) | P1 |
| B14 | Predict answer with wrong capital letter | Rejected, expected vs your output shown | P1 |

## C. Run, Submit, hints and solution (14 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| C01 | Run correct code with example input (logged in) | Exact expected output shown | P0 |
| C02 | Run with custom stdin (change Input box) | Output uses custom input | P0 |
| C03 | Run code that prints nothing | '(no output)' shown, not blank box | P1 |
| C04 | Submit correct solution | Accepted verdict, all tests pass, confidence % updates, Next question link | P0 |
| C05 | Submit wrong solution | Passed/total shown, failing visible test shows input/expected/your output | P0 |
| C06 | Hidden test fails, visible passes | Hidden test marked failed with edge-case hint, hidden data not revealed | P0 |
| C07 | Submit twice quickly / double-click Run | Buttons disabled while busy; only one run executes | P1 |
| C08 | Click Run while Submit is checking | Run disabled until checking finishes (and vice versa) | P1 |
| C09 | Hint button x3 | Hints appear one by one in order, then 'All hints shown' disabled | P0 |
| C10 | Hints after refresh | Previously shown hints stay shown | P1 |
| C11 | Solution button before first submit | Disabled with 'unlocks after first submit' label | P0 |
| C12 | Solution after first submit (pass or fail) | Solution + explanation shown | P0 |
| C13 | Attempts counter | Each submit increments attempts; question row shows attempted state | P1 |
| C14 | Solve last question of a topic | Finish topic flow; topic card shows Completed | P1 |

## D. Progress, confidence and reset (10 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| D01 | Solve 1 question in a topic | Topic confidence 10%, header solved count +1 | P0 |
| D02 | Solve all 10 in a topic | Confidence 100%, Completed badge | P0 |
| D03 | Weak-topic card after attempts in 2 topics | Lowest-confidence attempted topic suggested for revision | P1 |
| D04 | Progress survives refresh and browser restart | Solved/drafts/hints/attempts restored from localStorage | P0 |
| D05 | Guest progress then sign up | Guest progress carries into the new account | P1 |
| D06 | Login on second browser/device | Progress loads from Supabase | P0 |
| D07 | Reset all progress (confirm) | Everything cleared locally and in Supabase, dashboard 0/150 | P1 |
| D08 | Reset all progress (cancel confirm) | Nothing changes | P2 |
| D09 | Corrupted localStorage value | App starts fresh instead of crashing | P2 |
| D10 | Two different accounts on same browser | Each account sees only its own progress | P0 |

## E. Auth (email + password) (18 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| E01 | Sign up with name/email/password/confirm | Account created and logged in immediately (no confirmation link) | P0 |
| E02 | Sign up without name | Works (name optional), header shows email | P1 |
| E03 | Sign up with mismatched confirm password | Clear error, no account created | P0 |
| E04 | Sign up with password under 6 characters | Clear error before submit | P0 |
| E05 | Sign up with invalid email format | Clear error with example | P0 |
| E06 | Sign up with already-registered email | 'Already has an account, log in instead' error | P0 |
| E07 | Eye toggle on password and confirm password | Each eye independently shows/hides its field, icon changes | P1 |
| E08 | Eye toggle on login password | Shows/hides password | P1 |
| E09 | Log in with correct credentials | Logged in, returns to the page you came from | P0 |
| E10 | Log in with wrong password | Friendly wrong email/password error, no crash | P0 |
| E11 | Log in with unregistered email | Same friendly error (does not leak which part is wrong) | P1 |
| E12 | Forgot password with email filled | Reset email sent message; link opens reset flow | P0 |
| E13 | Forgot password without typing email | Asks to type email first | P2 |
| E14 | Session persistence: refresh / reopen browser | Still logged in | P0 |
| E15 | Log out from header and account page | Logged out, Run/Submit locked again, reading still open | P0 |
| E16 | Guest clicks Run/Submit | Auth gate shown with Sign up/Log in, return to same question after login | P0 |
| E17 | Double-click Sign up/Log in submit | Button disabled while pending, single request | P1 |
| E18 | Account page while logged out | Redirects to login | P1 |

## F. Supabase sync and offline fallback (10 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| F01 | Solve question online | user_progress row updated in Supabase; submission row inserted | P0 |
| F02 | Go offline, solve question, come back online | Local progress kept; next save syncs (no data loss) | P1 |
| F03 | Supabase unreachable at page load | Roadmap still loads; reading works; login shows clear error | P0 |
| F04 | Supabase keys missing in js/config.js | Setup notice on auth page; reading + docs still work | P1 |
| F05 | Draft typing for 30 seconds | Supabase writes debounced (not one write per keystroke) | P2 |
| F06 | Progress conflict: older local vs newer remote | Remote (account) progress wins on login | P1 |
| F07 | Submission history recorded | submissions row has question, code, passed, tests passed/total | P2 |
| F08 | Profile row created on signup | profiles row with email/name; account page shows it | P1 |
| F09 | Session token expiry / refresh | Auto-refresh keeps user logged in; expired session asks login | P1 |
| F10 | RLS: user A tries to read user B progress via API | Blocked by Row Level Security (0 rows) | P0 |

## G. Errors and edge cases (compiler) (12 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| G01 | Syntax error code | SyntaxError with message + line number, page does not freeze | P0 |
| G02 | Runtime error (divide by zero, NameError) | Error type + message + line number shown | P0 |
| G03 | Infinite while loop | Stops at 8s with time-limit message; engine restarts; next Run works | P0 |
| G04 | Empty code Run/Submit | No crash; '(no output)' / tests fail cleanly | P1 |
| G05 | Code needs more input than stdin provides | Friendly 'No more input' error | P1 |
| G06 | Wrong output format (extra label/space/case) | Test fails with expected vs your output diff visible | P0 |
| G07 | Very large output (print in loop 100k) | Page stays responsive; output truncated or handled without freeze | P2 |
| G08 | File-handling question (write then read) | Passes in browser Pyodide filesystem | P0 |
| G09 | Random/OTP question | Deterministic seeded output matches expected every run | P0 |
| G10 | Date/calendar question | Fixed-date output correct regardless of today's date | P0 |
| G11 | Import os/sys tricks, open('/etc/passwd') | Cannot access real device files; only browser sandbox FS | P0 |
| G12 | Code with emoji/Unicode/Hindi text | Prints correctly | P2 |

## H. Mobile, browsers and accessibility (12 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| H01 | Home page on 360px mobile | Cards stack, no horizontal scroll, tap targets usable | P0 |
| H02 | Question page on mobile | Problem above editor, editor usable, Run/Submit reachable | P0 |
| H03 | Editor typing on iOS Safari | No auto-zoom on focus (16px), keyboard does not hide Run button permanently | P1 |
| H04 | Auth page on mobile | Form fits, eye toggle tappable (40px) | P1 |
| H05 | Chrome, Edge, Firefox, Safari latest | Roadmap, auth, Run/Submit work in each | P0 |
| H06 | Keyboard only: Tab through home/auth | Visible focus ring on links/buttons/inputs in logical order | P1 |
| H07 | Screen reader: verdict and auth status | Announced via aria-live without moving focus | P1 |
| H08 | Labels on all inputs (email/password/editor/stdin) | Every field has a programmatic label | P1 |
| H09 | Colour contrast text/muted/badges | WCAG AA (4.5:1 body text) on white and hero | P1 |
| H10 | 200% browser zoom | Layout usable, no clipped buttons | P2 |
| H11 | Dark-mode OS setting | Site stays readable (light theme by design) | P2 |
| H12 | Slow CPU phone: first Run | Loading state clear; no frozen UI (worker thread) | P1 |

## I. Security (10 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| I01 | Learner code execution location | Runs only in browser Pyodide worker; never on server | P0 |
| I02 | XSS attempt in name/draft/statement rendering | Escaped, shown as text, no script execution | P0 |
| I03 | Supabase anon key in frontend | Only publishable/anon key; no service-role key anywhere in repo | P0 |
| I04 | js/config.js in Git | Gitignored; real keys never committed | P0 |
| I05 | Password handling | Never logged/stored in app code; Supabase Auth hashes it | P0 |
| I06 | Hidden tests/solutions visibility | Known limit: client-side data is inspectable; acceptable for practice, not exams | P1 |
| I07 | Brute-force login attempts | Supabase rate limit error shown after repeated failures | P1 |
| I08 | Reset-password link reuse/expiry | Expired link shows Supabase error, can request new one | P1 |
| I09 | HTTPS in production | Auth + CDN only over HTTPS; no mixed content | P0 |
| I10 | Dependency CDN compromise risk | Pinned Pyodide version; plan SRI/self-host for production | P2 |

## J. Performance and compiler speed (12 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| J01 | Cold first Run (fresh browser, fast Wi-Fi) | Engine preloads in background; first Run result target < 5s from page open | P0 |
| J02 | Cold first Run on Slow 4G | Clear 'Loading Python engine' state; result target < 15s; page usable meanwhile | P1 |
| J03 | Warm Run (engine ready) | Simple program output target < 300ms | P0 |
| J04 | Warm Submit (2-3 tests) | Verdict target < 1s for simple solutions | P0 |
| J05 | Run immediately after timeout restart | Engine already restarted in background; no full reload wait | P1 |
| J06 | Home page load (local server) | HTML/CSS/JS/curriculum measured in results below; target LCP < 2.5s on 4G in production | P0 |
| J07 | curriculum.json size | 239 KB raw / ~40 KB gzip; production CDN must gzip/brotli it | P1 |
| J08 | Repeat visit cache | Static assets + Pyodide served from browser cache; engine ready faster | P1 |
| J09 | Typing in editor with large draft | No input lag; draft save does not block typing | P1 |
| J10 | Submit solution with 1s computation per test | Verdict within timeout; UI shows checking state | P2 |
| J11 | Engine load failure (CDN blocked/offline) | Clear error + Retry button; reading still works | P0 |
| J12 | Memory: 50 runs in one session | No steady memory growth / tab crash (worker reused) | P2 |

## K. Load and load balancer (14 cases)

| ID | Test case (steps) | Expected result | Priority |
|----|-------------------|-----------------|----------|
| K01 | 50 concurrent users fetching home assets | 100% success on local test (measured below) | P0 |
| K02 | 100 concurrent users | 100% success (measured below) | P0 |
| K03 | 200 concurrent users | 100% success (measured below); p95 noted | P0 |
| K04 | 500-1000 concurrent users (production CDN) | Target: 100% success, p95 asset < 500ms via Vercel/Cloudflare edge cache | P0 |
| K05 | Spike: 0 to 1000 users in 1 minute (production) | CDN absorbs static spike; no origin overload (no origin for static) | P1 |
| K06 | Soak: 200 users for 30 minutes (production) | No error-rate growth, no Supabase connection exhaustion | P1 |
| K07 | Compiler load under many users | Zero server compile load: Pyodide runs in each browser; load scales with users' devices | P0 |
| K08 | Supabase Auth burst (100 signups/min) | Within Supabase rate limits; friendly errors beyond limit | P1 |
| K09 | Supabase progress writes burst | Debounced upserts; connection pooling (Supavisor) handles concurrency | P1 |
| K10 | Load balancer behaviour (production) | Vercel/Cloudflare anycast LB routes to nearest edge; static cache hit ratio target > 95% | P0 |
| K11 | One edge region down (production) | Traffic fails over to other regions automatically (CDN), site stays up | P1 |
| K12 | Cache invalidation after new deploy | New curriculum/app version served within minutes; no stale mixed versions | P1 |
| K13 | Load test script rerun by developer | scripts/load_test.py runs stdlib-only against local or deployed URL | P1 |
| K14 | Local dev server limit honesty | python http.server is single-machine dev only, NOT production load proof | P1 |
