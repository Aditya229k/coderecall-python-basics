# CodeRecall — White-Box Test Report (front-end user journeys)

Date: 2027-01-01 · Method: white-box — internal state machines and branches
were mapped from the code first, then driven like a real front-end user
(clicks, typing, navigation) through `scripts/white_box_tests.mjs` using a
DOM shim, in-memory fake Supabase (`scripts/fake-supabase.mjs`) and a
scriptable mock Pyodide worker. **Real-browser Pyodide and live Supabase are
not verified here** (no headless browser; real keys only on the user's PC)
and are listed as remaining manual checks — never faked as passes.

Run it:

```bash
FAKE_GUEST=1 node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
FAKE_GUEST=1 WB_MODE=corrupt node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
FAKE_GUEST=1 WB_MODE=engine-recovery node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
FAKE_GUEST=1 WB_MODE=engine-submit node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
FAKE_REMOTE_SOLVED=variables-1 WB_MODE=sync node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
FAKE_REMOTE_SOLVED=variables-1 FAKE_PROGRESS_ERROR=1 WB_MODE=sync-error node --experimental-loader ./scripts/test-loader.mjs scripts/white_box_tests.mjs
node scripts/worker_tests.mjs
python3 scripts/run_all_tests.py --write-results   # runs all of the above too
```

Result: **white-box 57/57 checks passed** (main journey 38, corrupt storage 3,
engine recovery 4, engine-down submit 4, fresh-origin sync 4, sync-error 4) and **worker branches 7/7**, inside
the full automated suite (see `docs/test-results.md`).

## Branches covered

| Area | Branch / path | How driven | Result |
|------|---------------|------------|--------|
| Engine | idle → loading → ready (idle preload) | Guest opens home, header status | Pass |
| Engine | error → one auto-retry → error → manual retry → ready | `WB_MODE=engine-recovery`, scripted failing workers | Pass |
| Engine | warm-up must not retry failed engine per navigation | Question open while error: no new worker | Pass (fixed) |
| Engine | submit while engine down | `WB_MODE=engine-submit`: problem shown, retry visible | Pass |
| Engine | failed submit ≠ attempt, solution stays locked | Attempt count + solution button checked | Pass (fixed) |
| Engine | infinite-loop timeout → worker killed → background restart → next run | Hanging mock run, 8 s timeout, then Run again | Pass |
| Engine | other pending run on another question during timeout | Hang on Q1, slow run on Q3, both settle with restart message | Pass (fixed) |
| Engine | stale worker message ignored; failed worker terminated | DOM engine-fail suite | Pass |
| Engine | file:// guidance, no worker started | DOM file:// suite | Pass |
| Engine | load timeout (60 s) branch | Code path reviewed; not waited out in tests | Manual |
| Worker | jsDelivr ok / script-fail→unpkg / load-fail→unpkg / both fail reasons | `worker_tests.mjs` vm simulation | Pass |
| Worker | init twice idempotent, unknown message ignored, run reply | `worker_tests.mjs` | Pass |
| Worker | run after total load failure retries CDNs, reports error | `worker_tests.mjs` | Pass |
| Worker | RUNNER template keeps literal `\\n` (2027-01-01 regression) | Evaluated template inspected + compiled as Python in run_all | Pass |
| Auth | guest reads doc/question, Run/Submit gated, no attempt counted | Main journey | Pass |
| Auth | signup returns to question being read; stale return-hash cannot hijack | Seeded stale hash, signup from question | Pass (fixed) |
| Auth | double submit (signup/login/reset/forgot) = one backend call | Concurrent form dispatches / double clicks | Pass (fixed) |
| Auth | wrong password friendly error, stays on login | Main journey | Pass |
| Auth | logout → guest header; login restores progress + drafts | Main journey | Pass |
| Auth | login/signup route while logged in → account; account page | Main journey | Pass |
| Auth | reset page eye toggles independent; update password once | Main journey | Pass |
| Auth | token-refresh / duplicate SIGNED_IN same user: no re-render | Code guard (`lastAuthUserId`); duplicate callback in fake signup/login journey | Pass |
| Auth | needs-email-confirmation branch | Fake backend `confirm@example.com` path exists; UI branch reviewed | Pass (code) |
| Progress | guest draft merges into account on signup + saved to account row | Seeded guest draft, signup, fake DB row checked | Pass |
| Progress | wrong submit → hints 1→3 disable → solution → correct → confidence/header | Main journey | Pass |
| Progress | hint click keeps code, custom stdin, output (in-place update) | Type code + stdin, click hint | Pass (fixed) |
| Progress | predict draft + code draft survive navigation and relogin | Main journey | Pass |
| Progress | weak topic + Continue after partial solve; reset cancel/confirm (local+remote) | Main journey | Pass |
| Progress | wrong-shaped stored progress (valid JSON) sanitized, typing safe | `WB_MODE=corrupt` | Pass (fixed) |
| Progress | superseded debounced save promise resolves | Node unit in run_all | Pass (fixed) |
| Progress | fresh origin, session at boot, remote solved elsewhere → restored, not overwritten; second solve keeps both | `WB_MODE=sync`, seeded remote row, empty localStorage | Pass |
| Progress | `user_progress` load/save error: visible notice, no overwrite of unread remote, recovery on `online` merges offline draft | `WB_MODE=sync-error`, fake table errors then recovers | Pass (fixed) |
| Routing | unknown hash, topic without id → home; invalid topic/question panels | Main + DOM suites | Pass |
| Routing | last reading page remembered for login return | Main journey | Pass (fixed) |
| Run/Submit | busy guard double-click = one attempt/run | Main + DOM suites | Pass |
| Run/Submit | editor Enter replaces selection, keeps indent; Tab; Ctrl+Enter | Main + DOM suites | Pass |
| XSS/escaping | display name, run output, run error, draft `</textarea><script>` | Injected payloads through signup/Run/draft re-render | Pass |
| XSS/escaping | curriculum ids URL-safe; titles with backticks render as text | Data scan + topic/question renders | Pass |
| Escaping audit | backslash escapes in template literals building Python/HTML | Grep audit + run_all check: only intentional `\\n` in RUNNER; `\n` in `<pre>` templates is a real newline by design | Pass |

## Bugs found by this pass and fixed

1. **Hint click lost custom stdin/output** — it re-rendered the whole
   question. Now hints update in place.
2. **Auth double-submit** — signup/login/reset/forgot could fire twice
   (double-click, Enter resubmit). Added in-flight guards.
3. **Signup/login bounced home** — return hash was consumed by both the
   auth-change listener and the form handler. Form handler now only
   navigates if still on an auth page; last reading page is remembered so
   a stale return hash cannot hijack the redirect.
4. **Wrong-shaped stored progress crashed typing** — valid JSON with e.g.
   `drafts` as a string threw in strict mode. `readStoredProgress` now
   sanitizes every field's shape/type.
5. **Engine warm-up retried on every question navigation** after a load
   failure (CDN spam). Background warm-up no longer retries from error;
   only Run/Submit/Retry do.
6. **Timeout left other pending runs hanging** until their own 8 s timeout
   with a misleading message. They now resolve immediately with a
   "engine restarted, press Run again" message.
7. **Engine-down submit counted as an attempt** and could unlock the
   solution. Attempts now count only when tests actually ran.
8. **Token refresh / duplicate SIGNED_IN could re-render mid-typing** —
   same-user auth events are now ignored in the app listener; account page
   also guards against rendering after navigating away.
9. **Superseded debounced save promise never resolved** — awaiters could
   hang. It now resolves when superseded.
10. **Weak-topic card suggested revision at 100% confidence** — only
    suggested below 100% now.
11. **Progress sync failure was silent and destructive** (2027-01-02 report:
    solved on localhost while logged in, 0 solved on the live site with the
    same account). Merge/hydrate logic itself was correct, but any
    `user_progress` load/save error (missing table, RLS, offline) was only
    `console.warn` — the learner saw 0 solved with no explanation, and the
    next save/`online` handler upserted the empty local copy over the
    unread remote row. Now: load failure marks the remote unknown and
    blocks online saves until a load succeeds, save/load failures show a
    header notice ("could not be saved/loaded — will retry"), retry runs
    on `online` and every 15 s, and a solve flushes immediately instead
    of waiting for the 1.2 s debounce.

## Remaining uncovered branches (honest list)

- **Real browser (user's Chrome, 127.0.0.1:5500):** actual Pyodide load
  from jsDelivr/unpkg after the `\\n` fix, cold/warm Run timing, real
  infinite-loop timeout, editor behaviour, mobile/iOS layout. After sync +
  Ctrl+F5: open a question, header should reach "Python engine: ready ✓",
  then Run and Submit once.
- **Live Supabase (real keys on user's PC):** real signup/login/logout,
  duplicate email, forgot-password email + reset link, session persistence
  after reopen, second-device progress, RLS, rate limits.
- **Engine 60 s load-timeout branch:** reviewed in code, not waited out in
  automated tests.
- **Production/CDN:** deploy-time caching, HTTPS, load-balancer behaviour —
  only testable after deployment (`scripts/load_test.py --url <deployed>`).
