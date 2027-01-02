# CodeRecall — Test Results (all 138 cases executed)

Date: 2027-01-02 · Environment: local machine, Python http.server (threaded), Node DOM-shim suite with in-memory fake Supabase + mock Pyodide worker, CPython runner-logic tests. **No headless browser was available** (no Chromium/Playwright), and `js/config.js` here has placeholder keys, so live Supabase auth and real-browser/Pyodide-CDN timing are Blocked/Manual below — not faked.

## Summary

**Pass 97 · Fail 0 · Blocked 21 · Manual 20 · Total 138**

| Area | Pass | Fail | Blocked | Manual | Total |
|------|------|------|---------|--------|-------|
| A. Roadmap, topics and docs | 11 | 0 | 0 | 1 | 12 |
| B. Question types and editor | 14 | 0 | 0 | 0 | 14 |
| C. Run, Submit, hints and solution | 13 | 0 | 0 | 1 | 14 |
| D. Progress, confidence and reset | 7 | 0 | 1 | 2 | 10 |
| E. Auth (email + password) | 13 | 0 | 5 | 0 | 18 |
| F. Supabase sync and offline fallback | 5 | 0 | 4 | 1 | 10 |
| G. Errors and edge cases (compiler) | 11 | 0 | 0 | 1 | 12 |
| H. Mobile, browsers and accessibility | 4 | 0 | 0 | 8 | 12 |
| I. Security | 7 | 0 | 3 | 0 | 10 |
| J. Performance and compiler speed | 6 | 0 | 0 | 6 | 12 |
| K. Load and load balancer | 6 | 0 | 8 | 0 | 14 |

## Measured numbers

- verify_questions.py: **ALL PASS 150/150**; question types {'code': 117, 'predict': 17, 'fix-bug': 4, 'mini-task': 12}
- DOM UI suite: **63/63 checks passed** (scripts/dom_tests.mjs, fake Supabase + mock worker)
- White-box journey suite: **57/57 checks passed** (scripts/white_box_tests.mjs guest→signup→solve→logout→login, engine recovery/timeout, corrupt storage; see docs/white-box-test-report.md)
- /: HTTP 200, 1306 B, avg 7.9 ms local
- /styles.css: HTTP 200, 14712 B, avg 0.8 ms local
- /app.js: HTTP 200, 37531 B, avg 1.0 ms local
- /data/curriculum.json: HTTP 200, 239265 B, avg 1.1 ms local
- /pyodide-worker.js: HTTP 200, 4538 B, avg 0.9 ms local
- /js/auth/auth-ui.js: HTTP 200, 13165 B, avg 0.8 ms local
- curriculum.json gzip: 39345 B
- Load 50 concurrent users: 200/200 success, 883 req/s, avg 38 ms, p50 33 ms, p95 86 ms (local dev server — not production)
- Load 100 concurrent users: 400/400 success, 808 req/s, avg 67 ms, p50 69 ms, p95 110 ms (local dev server — not production)
- Load 200 concurrent users: 800/800 success, 805 req/s, avg 139 ms, p50 162 ms, p95 212 ms (local dev server — not production)
- Load 500 concurrent users: 2000/2000 success, 834 req/s, avg 274 ms, p50 279 ms, p95 460 ms (local dev server — not production)
- Contrast ratios: {'body text': 16.1, 'muted': 5.83, 'accent link': 6.29, 'green badge': 4.57, 'red': 5.3}

## Bugs found during this execution and fixed

1. **High** — `isSupabaseConfigured` was imported by auth/supabase-client but not exported from `js/config.example.js` (fresh setup would fail to load). Added the export to the example (and local placeholder config).
2. **Medium** — Conditions topic doc had only 1 example (spec: 2). Added elif example.
3. **Medium** — No set-new-password page after reset email link. Added `#/reset-password` page + `updatePassword()` + recovery-link routing.
4. **Medium** — Guest progress could be lost on login when remote progress existed. Added `mergeProgress()` (guest kept, remote wins conflicts).
5. **Low** — Huge program output was unbounded. Runner now truncates at 20,000 chars with a note; stderr is captured too.
6. **Low** — No sync retry after offline save failure. Added `online` event re-save.
7. **High (reported 2027-01-01)** — 'Python engine: failed to load' in a real browser with no visible retry: single CDN (jsDelivr only), failed worker never terminated, Retry button hidden unless Run/Submit failed, generic message hid the real reason. Fixed: jsDelivr→unpkg fallback in the worker, failed worker terminated + stale-message guard, cache-busted worker URL, one automatic retry, Retry visible immediately on question pages, real error detail in header, file:// localhost guidance. Covered by scripts/worker_tests.mjs + DOM engine-fail (7/7) and file:// (3/3) suites. Real-browser Pyodide load remains a manual check.
8. **White-box pass (2027-01-01)** — guest→student journeys exposed: hint click re-rendered the page (custom stdin/output lost), auth/reset/forgot double-submit, return-hash consumed twice (signup bounced home), wrong-shaped stored progress crashed typing, engine warm-up retried on every question navigation, timeout left other pending runs hanging, engine-down submit counted an attempt, token-refresh could re-render mid-typing, superseded debounced save promise hung. All fixed with regression checks in scripts/white_box_tests.mjs (57 checks); detail in docs/white-box-test-report.md.

## Every case

### A. Roadmap, topics and docs

| ID | Status | Evidence |
|----|--------|----------|
| A01 | Pass | DOM suite: hero + 15 cards render |
| A02 | Pass | data check 15 topics/150 q + DOM playable badges x15 |
| A03 | Pass | data doc completeness all topics + DOM topic render |
| A04 | Pass | all 30 doc examples executed, outputs match |
| A05 | Pass | DOM invalid topic panel |
| A06 | Pass | DOM invalid question panel |
| A07 | Pass | DOM hash route reload identical; progress in localStorage |
| A08 | Pass | DOM hash navigation roadmap/topic/question; draft saved on input |
| A09 | Pass | DOM fetch-failure run shows server instructions panel |
| A10 | Manual | needs real browser/device check Slow 4G; loading text + non-blocking auth in code |
| A11 | Pass | DOM Start -> variables-1 |
| A12 | Pass | DOM Continue label + first unsolved |

### B. Question types and editor

| ID | Status | Evidence |
|----|--------|----------|
| B01 | Pass | DOM statement/example/starter/stdin prefilled |
| B02 | Pass | DOM predict snippet+answer, no Run button |
| B03 | Pass | DOM fix-bug starter; solutions verified 150/150 |
| B04 | Pass | DOM mini-task renders; 12 mini-tasks in data |
| B05 | Pass | DOM Tab inserts 4 spaces |
| B06 | Pass | DOM Enter-after-colon indent |
| B07 | Pass | DOM line numbers 1..200 sync |
| B08 | Pass | DOM draft restored + localStorage contains draft |
| B09 | Pass | DOM reset restores starter |
| B10 | Pass | DOM Ctrl+Enter runs once |
| B11 | Pass | DOM 200-line draft; editor overflow:auto CSS (visual check advised) |
| B12 | Pass | runner tab-indent code gives clear IndentationError+line |
| B13 | Pass | DOM predict trailing blanks accepted + normalize unit |
| B14 | Pass | DOM predict wrong answer rejected, expected shown |

### C. Run, Submit, hints and solution

| ID | Status | Evidence |
|----|--------|----------|
| C01 | Pass | runner exact output + DOM run flow (mock worker) |
| C02 | Pass | DOM custom stdin output |
| C03 | Pass | DOM '(no output)' |
| C04 | Pass | DOM accepted verdict + confidence + next link (fake login) |
| C05 | Pass | DOM 0/2 + expected vs your output |
| C06 | Pass | DOM hidden failure message, hidden expected not in page |
| C07 | Pass | DOM busy guard: 1 run despite double click |
| C08 | Pass | DOM Run+Submit both disabled while busy |
| C09 | Pass | DOM hints 1 by 1 then all-shown disabled |
| C10 | Pass | DOM hintsUsed persisted in localStorage |
| C11 | Pass | DOM solution disabled before submit |
| C12 | Pass | DOM solution+explanation after submit |
| C13 | Pass | DOM attempts=2 after two submits |
| C14 | Manual | needs real browser/device check solve Q10 end-to-end; Finish-topic link + Completed badge in code |

### D. Progress, confidence and reset

| ID | Status | Evidence |
|----|--------|----------|
| D01 | Pass | DOM confidence 10%, header 1/150 |
| D02 | Manual | needs real browser/device check solve 10/10; confidence formula + Completed badge in code |
| D03 | Pass | DOM weak-topic card after attempts |
| D04 | Pass | DOM localStorage drafts/hints/attempts/solved; refresh route test |
| D05 | Pass | mergeProgress unit: guest solved/drafts kept on signup merge |
| D06 | Blocked | needs live Supabase (real keys only on user's PC) second device login |
| D07 | Pass | DOM reset confirm 0/150 + fake DB row cleared |
| D08 | Pass | DOM reset cancel keeps 2/150 |
| D09 | Pass | DOM corrupted localStorage, app renders |
| D10 | Manual | needs real browser/device check/live two accounts; per-user storage keys in code |

### E. Auth (email + password)

| ID | Status | Evidence |
|----|--------|----------|
| E01 | Blocked | needs live Supabase (real keys only on user's PC); fake-backend signup flow passes in DOM suite |
| E02 | Pass | DOM name optional; displayName falls back to email |
| E03 | Pass | DOM mismatch error |
| E04 | Pass | DOM short-password error |
| E05 | Pass | DOM invalid-email error with example |
| E06 | Blocked | needs live Supabase (real keys only on user's PC); fake-backend duplicate error mapping passes |
| E07 | Pass | DOM both eyes independent show/hide |
| E08 | Pass | DOM login eye shows password |
| E09 | Blocked | needs live Supabase (real keys only on user's PC); fake-backend login + return-hash passes |
| E10 | Pass | DOM+unit friendly wrong-credentials error (fake backend) |
| E11 | Pass | same generic error as E10, no leak (fake backend) |
| E12 | Blocked | needs live Supabase (real keys only on user's PC) reset email; reset page + updateUser fake-tested |
| E13 | Pass | DOM forgot-without-email prompt |
| E14 | Blocked | needs live Supabase (real keys only on user's PC); persistSession:true configured |
| E15 | Pass | DOM logout, reading open, gate back |
| E16 | Pass | DOM guest gate + run blocked + return hash remembered |
| E17 | Pass | submit disabled while pending (code) + busy guard DOM |
| E18 | Pass | DOM account logged-out -> login |

### F. Supabase sync and offline fallback

| ID | Status | Evidence |
|----|--------|----------|
| F01 | Blocked | needs live Supabase (real keys only on user's PC); fake DB upsert+insert recorded in DOM suite |
| F02 | Manual | needs live Supabase + offline/online browser test; online-retry handler added |
| F03 | Pass | placeholder keys: roadmap renders, auth background, setup notice |
| F04 | Pass | DOM setup notice; docs readable |
| F05 | Pass | debounce 1200ms; DOM flush observed after ~1.4s, one upsert |
| F06 | Pass | mergeProgress unit: remote draft wins, best values kept |
| F07 | Blocked | needs live Supabase (real keys only on user's PC); fake submission row shape verified |
| F08 | Blocked | needs live Supabase (real keys only on user's PC); fake profile row shown on account page |
| F09 | Blocked | needs live Supabase (real keys only on user's PC); autoRefreshToken:true configured |
| F10 | Pass | schema: RLS on 3 tables, own-row policies (live API check advised) |

### G. Errors and edge cases (compiler)

| ID | Status | Evidence |
|----|--------|----------|
| G01 | Pass | runner SyntaxError+line |
| G02 | Pass | runner ZeroDivision/NameError+line |
| G03 | Pass | 8s timeout kill+background restart in app.js (real loop = browser) |
| G04 | Pass | runner empty code + DOM no-output |
| G05 | Pass | runner friendly No-more-input EOF |
| G06 | Pass | DOM expected-vs-got diff; normalize exact-match grading |
| G07 | Pass | runner 100k prints truncated to ~20k chars with note (fixed) |
| G08 | Pass | runner file write/read + verify file-topic solutions (Pyodide FS = browser) |
| G09 | Pass | seeded random deterministic x2 + verify modules topic |
| G10 | Pass | fixed-date Thursday 31-12-2026 + verify |
| G11 | Manual | needs real browser/device check Pyodide sandbox FS; no server execution by design |
| G12 | Pass | runner Hindi/emoji output correct |

### H. Mobile, browsers and accessibility

| ID | Status | Evidence |
|----|--------|----------|
| H01 | Manual | needs real browser/device check 360px visual; stacking media query present |
| H02 | Manual | needs real browser/device check mobile question layout; 1-column grid CSS |
| H03 | Manual | needs iOS Safari; 16px inputs CSS present |
| H04 | Manual | needs real browser/device check mobile auth; 40px eye target CSS |
| H05 | Manual | needs Chrome/Edge/Firefox/Safari real runs |
| H06 | Pass | focus-visible CSS on links/buttons/inputs (keyboard walk advised) |
| H07 | Pass | aria-live on verdict/output/auth status |
| H08 | Pass | labels editor/stdin/answer/email/name/password fields |
| H09 | Pass | contrast computed {'body text': 16.1, 'muted': 5.83, 'accent link': 6.29, 'green badge': 4.57, 'red': 5.3} |
| H10 | Manual | needs real browser/device check 200% zoom visual |
| H11 | Manual | needs real browser/device check dark-OS visual; light theme fixed in CSS |
| H12 | Manual | needs slow phone; worker thread + loading states in code |

### I. Security

| ID | Status | Evidence |
|----|--------|----------|
| I01 | Pass | Pyodide Web Worker only; no server execution code |
| I02 | Pass | esc() unit neutralizes script payload; esc used in renders |
| I03 | Pass | repo scan: no service-role/secret key |
| I04 | Pass | .gitignore js/config.js; example placeholders only |
| I05 | Pass | no password storage/logging in app code; Supabase hashes |
| I06 | Pass | known limit confirmed: solutions/tests in client JSON (practice only) |
| I07 | Blocked | needs live Supabase (real keys only on user's PC) rate-limit behaviour |
| I08 | Blocked | needs live Supabase (real keys only on user's PC) reset-link expiry |
| I09 | Blocked | needs deployed production site/CDN HTTPS check |
| I10 | Pass | Pyodide pinned v0.26.4 (SRI/self-host still recommendation) |

### J. Performance and compiler speed

| ID | Status | Evidence |
|----|--------|----------|
| J01 | Manual | needs real browser/device check cold Run timing; idle+question preload in code |
| J02 | Manual | needs real browser/device check Slow-4G cold timing; loading state in code |
| J03 | Manual | needs real browser/device check warm Run <300ms target; CPython runner proxy measured |
| J04 | Manual | needs real browser/device check warm Submit <1s target |
| J05 | Pass | timeout restart in background (code) |
| J06 | Pass | local assets measured {'/': {'status': 200, 'bytes': 1306, 'avg_ms': 7.9}, '/styles.css': {'status': 200, 'bytes': 14712, 'avg_ms': 0.8}, '/app.js': {'status': 200, 'bytes': 37531, 'avg_ms': 1.0}, '/data/curriculum.json': {'status': 200, 'bytes': 239265, 'avg_ms': 1.1}, '/pyodide-worker.js': {'status': 200, 'bytes': 4538, 'avg_ms': 0.9}, '/js/auth/auth-ui.js': {'status': 200, 'bytes': 13165, 'avg_ms': 0.8}, 'curriculum_gzip_bytes': 39345} |
| J07 | Pass | curriculum raw/gzip measured, gzip 39345 B |
| J08 | Manual | needs real browser/device check repeat-visit cache timing |
| J09 | Pass | draft save debounced 1.2s; typing handler lightweight |
| J10 | Pass | runner 1s-computation completed in 1.00s (CPython proxy) |
| J11 | Pass | engine load-error -> message + Retry button (code path) |
| J12 | Manual | needs real browser/device check 50-run memory check; single warm worker reused |

### K. Load and load balancer

| ID | Status | Evidence |
|----|--------|----------|
| K01 | Pass | load_test 200/200 success, 883 req/s, p95 86 ms (local) |
| K02 | Pass | load_test 400/400 success, 808 req/s, p95 110 ms (local) |
| K03 | Pass | load_test 800/800 success, 805 req/s, p95 212 ms (local) |
| K04 | Blocked | needs deployed production site/CDN; local 500-user level: load_test 2000/2000 success, 834 req/s, p95 460 ms (local) |
| K05 | Blocked | needs deployed production site/CDN spike test |
| K06 | Blocked | needs deployed production site/CDN 30-min soak |
| K07 | Pass | architecture: Pyodide in each browser, zero server compile load |
| K08 | Blocked | needs live Supabase (real keys only on user's PC) auth burst |
| K09 | Blocked | needs live Supabase (real keys only on user's PC) write burst; debounce in code |
| K10 | Blocked | needs deployed production site/CDN CDN anycast/cache-hit measurement |
| K11 | Blocked | needs deployed production site/CDN region failover |
| K12 | Blocked | needs deployed production site/CDN deploy cache invalidation |
| K13 | Pass | load_test.py rerun here stdlib-only, levels 50-500 |
| K14 | Pass | honesty note in test-cases.md + this report |

## What the user must still check manually (grouped)

1. **Live Supabase (real keys on your PC):** signup/login/logout, duplicate email, forgot-password email + reset page, session after reopen, second device progress, two accounts, offline→online sync, RLS via API, rate limits (E01, E06, E09, E12, E14, D06, D10, F01, F02, F07–F10, I07, I08, K08, K09).
2. **Real browser/device:** cold/warm Run + Submit timing, Slow-4G load, mobile 360px + iOS Safari, Chrome/Edge/Firefox/Safari, 200% zoom, dark-OS, slow phone, 50-run memory, Pyodide sandbox file access, solve Q10 and 10/10 topic completion (A10, C14, D02, G11, H01–H05, H10–H12, J01–J04, J08, J12).
3. **After deploying (Vercel/Cloudflare):** HTTPS, 500–1000 concurrent CDN load, spike, soak, cache-hit ratio, region failover, deploy invalidation (I09, K04–K06, K10–K12) via `python scripts/load_test.py --url <deployed>`.

Rerun everything automatable: `python3 scripts/run_all_tests.py --write-results`
