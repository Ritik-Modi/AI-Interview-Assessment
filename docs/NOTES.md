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

