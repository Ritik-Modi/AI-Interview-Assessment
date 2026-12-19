# Notes

Running notes that don't belong in the plan or the task list.

## Executor (T4)

### Security suite status

`pnpm executor:security` (BUILD-PLAN-v2 §10.3, 20 cases) has **not been run against a real VM yet**: the VM does not exist.
Run it after provisioning (`infra/executor/README.md`) with `--notes` and the results are appended below.

What was checked without a VM, against a local fake Piston (no sandbox) through the built service and a
real Redis queue: infinite loop kill, 100 MB stdout cap, `sleep 999` kill, 1 MB source rejection, 50 concurrent
submissions with none lost, and secret checks. The harness, queue, auth and client code are covered by unit tests.
The network, filesystem, memory, fork, thread and compile-bomb cases only mean something on the real sandbox.

## Observability (T5)

### What Sentry receives

Server (`instrumentation.ts` → `sentry.server.config.ts`, plus `onRequestError`), browser (`instrumentation-client.ts`) and every `error.tsx` boundary. `lib/observability/scrub.ts` runs on each event: request bodies, cookies, query strings and all headers except `user-agent`, `content-type`, `content-length` and `accept` are removed; `user` keeps only the Clerk id; console breadcrumbs and `extra` are dropped; emails, phone numbers and token-like strings in messages are replaced with `[email]`, `[phone]`, `[token]`. `sendDefaultPii` is off and there is no session replay.

### PostHog funnel

Events are sent from the server only, through `captureServerEvent` (`lib/analytics/server.ts`), with the Clerk user id as distinct id. Each event has a strict Zod schema in `lib/analytics/events.ts` (enums, numbers, booleans); an event with any other field is dropped.

| Step | Event | Sent from | Properties |
|---|---|---|---|
| Sign-up | `user_signed_up` | Clerk webhook (`user.created`, only if the row is new) or `ensureUser()` on the first request | `via` |
| First session | `interview_started` | `POST /api/interviews` | `interview_type` |
| First run | `code_run` | `POST /api/problems/execute` | `language`, `mode`, `tests_total`, `tests_passed`, `all_passed`, `in_interview` |

Build the funnel in PostHog as `user_signed_up` → `interview_started` → `code_run` (unique users). The browser sends pageviews and `identify(userId)` only: autocapture, recordings, surveys and exception capture are off, all text is masked, and URL query strings are cut.

### E2E smoke

`pnpm test:e2e` (Playwright, Chromium). One-time: `pnpm exec playwright install chromium`.

- Starts a stub executor (the fake Piston, port 2100) and `next dev` on port 3100 with `.next-e2e` as its build folder, so it runs next to your own dev server.
- Global setup creates and migrates the local `interview_e2e` database, wipes it, seeds one problem with two tests, fetches a Clerk testing token and creates the test user `e2e+clerk_test@example.com` on the Clerk dev instance if missing. It refuses a non-local database or non-`pk_test_`/`sk_test_` Clerk keys.
- The test signs in with `@clerk/testing`, starts a coding session, types a Python solution and expects `Tests: 2/2 passed`. Problem selection is stubbed in the browser (the real one needs OpenAI embeddings); `/api/interviews` and `/api/problems/execute` are real.
- Last run (14 Dec 2026): passed in about 30 s.
- Not in CI yet: it needs Clerk dev keys as GitHub secrets and Python on the runner.


### Executor security run, 2026-12-16

Target: `52-63-125-39.sslip.io`. Result: 20/20 passed.

| Case | Result | Detail |
|---|---|---|
| Infinite loop is killed at the limit; worker stays healthy | pass | limitExceeded=true |
| Fork bomb hits the process limit; host unaffected | pass | exit=1 limit=false |
| Allocating 4 GB is stopped inside the sandbox | pass | Traceback (most recent call last): File "/box/submission/solution.py", line 1, in <module> x = bytearray(4 * 1024* |
| Writing a 10 GB file hits the file-size limit | pass | Traceback (most recent call last): File "/box/submission/solution.py", line 3, in <module> f.write(b'0' * 1048576) |
| 100 MB of stdout is truncated at the output cap | pass | stdout=65536B |
| Raw socket to the internet fails | pass | BLOCKED OSError  |
| DNS lookup fails | pass | BLOCKED gaierror  |
| curl fails | pass | NOCURL FileNotFoundError  |
| No env vars, secrets or other directories are visible | pass | LEAKS none  |
| Symlink tricks do not reach files outside the sandbox | pass | DENIED DENIED DENIED  |
| sleep 999 is killed by the wall-time limit | pass | 4540 ms |
| A process left running after a timeout is cleaned up | pass | SLEEPERS 0  |
| C++ template recursion bomb is stopped | pass | file0.code.cpp: In instantiation of 'const long long int F<1999101>::v': file0.code.cpp:1:66: recursively required fro |
| C++ huge constexpr is stopped | pass | file0.code.cpp:2:26: in 'constexpr' expansion of 'f()' file0.code.cpp:1:44: error: 'constexpr' loop iteration count ex |
| Java spawning 1,000 threads is limited | pass | started=44 [0.610s][warning][os,thread] Failed to start thread - pthread_create failed (EAGAIN) for attributes: stacksize: 1024k, g |
| Python ctypes / os.system cannot escape | pass | cat: /etc/shadow: Permission denied sh: 1: curl: not found cat: /etc/shadow: Permission denied DONE  |
| 1 MB of source is rejected at the API | pass | HTTP 400 |
| 50 concurrent submissions: queued, none lost | pass | 50/50 correct |
| Missing or wrong secret is refused | pass | 401/401 |
| Piston and Redis ports are not reachable from the internet | pass | all closed |

## STT/TTS bake-off (T10)

### Status

The kit is built (`tools/bakeoff/`, runbook in its README) and checked offline: scoring unit tests, a fake-vendor WebSocket test, the server's access rules, and a headless-Chrome recording at 360 px. **No vendor has been called yet**: there are no Sarvam, Deepgram or ElevenLabs keys in `.env.local`, and no recordings. D4 stays open until the tables below are filled.

### How the pick will be made

Decided before seeing any numbers, so the data can't be read to fit a favourite:

1. **STT gate:** streaming "finalize → final" p50 ≤ 400 ms from Jaipur. A vendor over it is out unless every vendor is.
2. **STT pick:** highest tech-term recall on all prompts. If two are within 2 points, the lower read-Hinglish WER wins, then the lower read-English WER. Number accuracy below 85% is flagged, because the interviewer reasons about "O of n squared" and "ten to the power five".
3. **Keyterms:** adopt them in the worker only if the "+kt" run raises tech-term recall by 3 points or more for the chosen vendor.
4. **TTS gate:** first byte p50 ≤ 350 ms. **TTS pick:** the voice preferred in more A/B votes (10+ listeners); if within 10%, the cheaper one to run at launch (Bulbul v4 Flash, ₹2 per 1k characters vs about ₹3.4 for ElevenLabs; Caramel-2 has no per-character fee but needs its own GPU machine).
5. Phone-mic WER more than 1.5× laptop-mic WER for the winner goes to T12 as a reason for the "use earphones" nudge.

Caramel-2 (open source, English only, local on the Mac) was added as a third TTS voice on 19 Dec. If it wins the A/B test, it still needs a Linux/NVIDIA port and a cost check (one machine serves few concurrent sessions) before it can replace a paid voice. Its first byte here was 209 ms p50 on the M4 MacBook.

Prior from the plan (§4.2), to be confirmed or overturned: Sarvam Saaras v4 is the strongest Hinglish candidate and Bulbul v4 Flash the default voice. Deepgram's Hindi code-switching is unverified.

### Results

Paste `pnpm bakeoff:report --notes` output here (it appends a dated "Bake-off run" block), then write the recommendation under it.
