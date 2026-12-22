# Build tasks (one T3 thread per task, run in order)

Source of truth: [BUILD-PLAN-v2.md](./BUILD-PLAN-v2.md) (called "the plan" below; § numbers refer to it). Each thread does exactly one task, commits on its milestone's stage branch (see "Branches" below), pushes that branch to `origin` once the checks pass, ticks its box here, and adds a short "Handoff" note under the task: what was built, how to run it, and what the next task must know.

## Branches (decided 22 Dec 2026)

`main` is production: Vercel deploys it to the live InterviewAI app. No task commits straight to `main`.

| Branch | Tasks |
|---|---|
| `stage/m2-coding-voice` | T13–T16b |
| `stage/m3-skill-map` | T17–T21 |
| `stage/m4-launch` | T22–T29 |
| `stage/m5-post-launch` | T30–T38 |

- A task thread checks out its milestone's stage branch, pulls it, commits there and pushes it. Vercel builds a preview URL for every push; test there.
- When a milestone's exit check passes, Ritik merges its stage branch into `main`. That merge is the only thing that changes production.
- Before starting the next milestone, merge `main` into its stage branch so it has the previous milestone and any hotfixes.
- Small fixes to what is live (M1 voice, M0) go on a short `fix/<name>` branch off `main` and merge back, as before. Then merge `main` into the open stage branch.
- Never run migrations from a stage branch against the production database. Vercel Preview deploys already use the Neon `preview` branch and migrate it in their build (`docs/DEPLOY.md`); only `main` touches Neon `main`. All stage branches share Neon `preview`, so finish one milestone's migrations before starting the next.

Tasks marked 👤 need Ritik for an account, a credential, a payment, recordings or a review. The thread builds everything it can without that input, then stops and lists the exact steps left for Ritik.

## Decisions locked with defaults (until Ritik overrides)

| # | Decision | Default |
|---|---|---|
| D1 | Database host | **Neon Postgres** (closest region to Mumbai) via **Drizzle + postgres-js**. Local Postgres 17 for dev and tests. Supabase was never provisioned, so no data moves. supabase-js is removed in T2. |
| D2 | Auth | Keep Clerk. |
| D3 | Text LLMs | AI SDK router (`lib/ai/models.ts`). Anthropic defaults (Haiku 5.5 / Sonnet 5.5), OpenAI as the configured fallback per task. No free tiers that train on data for real users (§4.10). |
| D4 | Voice stack | LiveKit Agents for Node, self-hosted worker on a Mumbai VM, LiveKit Cloud media. STT and TTS: **ElevenLabs for both** (Ritik, 19 Dec): Scribe v3 Live (`scribe_v3_live`, realtime WebSocket) for STT and Flash v2.5 (`eleven_flash_v2_5`) for TTS with three Indian-English library voices (Ritik, 19 Dec): **Payal** `zEoa2AiakhTnKPSlAhoX` (female, young, clear, default), **Tripti** `MwUMLXurEzSN7bIfIdXF` (female, calm) and **Lohi** `gad8DmXGyu7hwftX9JqI` (male, calm). Env: `ELEVENLABS_TTS_VOICE_IDS` (comma-separated, first is the default) and `ELEVENLABS_TTS_VOICE_ID` (default only, used by the bake-off kit). The candidate picks one of the three before the interview, with Payal preselected; the choice is saved on the interview so a reconnect keeps the same voice. The first request to a library voice can take 13–16 s, later ones about 0.24 s, so the worker warms each voice at start-up. Provisional: the 20-user MVP test checks it on real voices, and STT/TTS sit behind a small interface so Sarvam or Deepgram can replace either side. Browser Web Speech stays as a fallback behind a flag. |
| D5 | Code execution | Self-hosted Piston on an isolated Linux VM with no egress, behind our own executor API with a queue. There is no Docker on the Mac, so dev runs against the VM (or Docker Desktop if Ritik installs it). |
| D6 | Problem format | stdin/stdout only in v1. Languages: C++, Java, Python, JavaScript. Exceptions: LLD problems use a small per-language driver (T16a), and DB design and SQL problems run on a sandboxed Postgres (T16b). |
| D7 | Content | Mix of two kinds (Ritik, 15 Dec). **Seeded problems** solved in-app: original problems plus Apache/MIT sources with attribution. **Linked problems**: LeetCode and Codeforces metadata, tags, ratings and URLs shown with a "Solve on" link, plus user stats. Never store their statement text (§7.5). |
| D8 | Payments | Polar, priced in INR, behind a `billing` interface. Smallest purchase ₹299 (§9.3). |
| D9 | Interview language | English only (Ritik, 19 Dec): the AI speaks English and asks for answers in English. Hindi fillers and short phrases ("haan", "acha", "matlab", "ek second") still have to transcribe cleanly and must not stop the AI. Hinglish answers may come back later as an option if users ask for it. |
| D10 | Age gate | 18+ at launch (§8.3). |
| D11 | First tracks | SDE fresher and Frontend. Non-tech tracks after launch, chosen from sign-up data. |
| D12 | Brand | Working name "InterviewAI" in code and UI copy. One config constant, so a rename is cheap. |

## Environment facts (checked 10 Dec 2026)

- macOS 27.2 (arm64), Node v26.15, pnpm 12.28. Next 16.2.9, React 19.2, AI SDK 7.1, Vitest 5.1, Zod 4.
- **The repo sits in iCloud-synced Desktop.** Dependencies install into `node_modules.nosync`, and `node_modules` is a symlink to it. Never recreate a plain `node_modules` folder. If a tool hangs reading files, check for iCloud "dataless" files first (`ls -lO`).
- Postgres 17.9 runs through Homebrew (`brew services`) on localhost:5432 as the current macOS user. pgvector is **not** installed yet (`brew install pgvector`, in T2).
- No Docker.
- `.env.local` has Clerk and the OpenAI and Anthropic keys. The Supabase and webhook values are empty. `PISTON_URL` points at the dead public API, so the run endpoint returns 503 until T4.
- The Anthropic account has no credit (seen 10 Dec). Live LLM calls fail until it is topped up, or until `AI_MODEL_<TASK>` points at OpenAI.
- Git remote: `origin` = `github.com:Ritik-Modi/AI-Interview-Assessment`. **Push `main` after each task's commits** (Ritik changed this rule on 11 Dec; before that nothing was pushed). Never force-push.

## Rules for every task

- Read `AGENTS.md` first. **Next 16 differs from your training data:** read the relevant guide in `node_modules/next/dist/docs/` before writing routes, caching, the proxy, server actions or metadata.
- Follow the plan. TypeScript strict. Keep code simple and explainable. Domain logic goes in plain modules under `lib/<domain>/` with unit tests, not in components or route handlers.
- **Every data access takes `userId` and filters by it.** No route trusts an id from the client without an ownership check. Add an "A cannot read B" test for every new user-owned table.
- LLMs: call `modelFor(task)` only, never a model ID in code. Use structured output with Zod. Treat resume, JD, transcript and code as data in prompts, never as instructions. Scores and plans are computed in code; the LLM writes wording only.
- No PII or resume text in logs or analytics. No secrets in the repo. Vendors (R2, LiveKit, STT/TTS, Polar, PostHog, Sentry) must have a dev fallback or skip cleanly when their keys are missing.
- UI: use the design system in `app/src/components/ds` and the tokens in `app/src/styles`. Convert any `.jsx` component you touch to `.tsx`. Pages must work at 360px width, except the coding editor, which shows a "use a desktop" notice.
- Run CLIs non-interactively (`--yes`, `</dev/null`, `CI=1`). Stop any dev server you start.
- These must pass before committing: `pnpm typecheck`, `pnpm lint` (no new errors in files you touched), `pnpm test`, `pnpm build`. From T2 on, also `pnpm db:migrate` on the dev DB. Run a manual smoke check when routes or UI change.
- One commit per task (or a few clear ones), then a separate commit that ticks the box and adds the handoff note.

## Tasks

### M0 · Fix foundations

- [x] **T0 M0 code fixes (done in thread sess_bc6abf6f)**
  - **Handoff (T0, commits a40fa3a..6df102c)**
    - **Built:**
      - `lib/ai/models.ts`: `modelFor(task)`, `resolveModelSpec`, `modelLabel`. Tasks are `interview`, `followup`, `hint`, `evaluate`, `report` and `parse`. Override any of them with `AI_MODEL_<TASK>=provider:model`.
      - All LLM calls use AI SDK structured output.
      - The interviewer gets the resume summary and is honest about being an AI.
      - `lib/executor/judge.ts` holds the backend-agnostic judge (normalised output compare, compile-error stop, bounded concurrency). `lib/executor/piston.ts` is the Piston client with limits and no public fallback.
      - The execute route checks interview ownership.
      - Vitest is set up (`pnpm test`, 25 tests). Config is `vitest.config.mts`, which stubs `server-only`.
    - **Contracts:** `RunResult`, `TestCase` and `JudgeResult` in `lib/executor/judge.ts`. `ExecutorUnavailableError` maps to HTTP 503.
    - **Known gap:** `/api/problems/evaluate` grades the problem text the client sends. T6 fixes it.

- [x] **T1 Lint baseline + project hygiene**
  - Fix the 19 existing ESLint errors (mostly `any` in scripts and services) so `pnpm lint` passes on the whole repo.
  - Add `format` and `format:check` scripts (Prettier is already installed) and a `.env.example` listing every variable with a comment.
  - Add `lib/brand.ts` holding the product name (D12).
  - Add a GitHub Actions CI file running typecheck, lint, test and build. Commit it, but don't push.
  - **Handoff (T1, commit 7319b6b)**
    - **Built:**
      - `pnpm lint` (`eslint .`) passes with 0 errors and 0 warnings on all 113 files (app, lib, scripts, test, configs). No `eslint-disable` anywhere. `eslint.config.mjs` also ignores `node_modules.nosync`, `data/`, `coverage/` and `InterviewAI Design System/`.
      - The `any`s are gone because the Supabase `Database` type now declares the `match_problems` RPC (`MatchProblemsRow`) and `ProblemsInsert.embedding`. T2 deletes these types anyway.
      - React-hooks errors fixed in the session pages: `interviewId` is read from the URL instead of copied into state by an effect; problem switching resets editor state in `goToProblem()` instead of an effect; the "latest callback" ref is updated in an effect. Dead code removed (`beginListening`, `saveTranscriptTurn`, unused vars). `app/page.tsx` uses `<Link>`.
      - `.prettierrc.json` (semicolons, single quotes, trailing commas, width 100, tailwind plugin): the style that most existing files already follow.
      - `.env.example` with every variable the code or Clerk reads, including `AI_MODEL_<TASK>` and `PISTON_URL`.
      - `lib/brand.ts` (`BRAND_NAME`, `BRAND_TAGLINE`), used in the root metadata and the landing footer.
      - `.github/workflows/ci.yml`: install, typecheck, lint, format:check, test and build on push and PR (Node 26, pnpm 12, dummy env). Checked locally with `.env.local` hidden and only the CI env set: build and tests pass.
    - **Contracts:** new code must pass `pnpm format:check`. `.prettierignore` ends with a list of 90 legacy files that are not formatted yet. I did not reformat the repo, to keep this diff reviewable. When you touch one of those files, run `pnpm exec prettier --write <file>` and delete its line from the list. Escape `[` and `]` in paths there.
    - **Bug fixed:** `submitCode` in `app/coding/session/page.tsx` was missing `language` from its deps, so a submission could send the old language.
    - **Run & verify:** `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build`.
    - **Gotchas:**
      - Turbopack refuses to build in a `git worktree` outside the repo, because the `node_modules` symlink points outside the project root. Build in this checkout.
      - pnpm lists `ai` and `dotenv` as "awaiting approval" (skills). This is harmless and needs no action.
      - T2 must remove the Supabase vars from `.env.example` and the CI env, and add `DATABASE_URL`. CI will then also need a Postgres service for the integration tests.
      - The dashboard still falls back to a hard-coded user name (`'Ritik Modi'`) when Clerk has no full name. That is out of scope here; fix it when the dashboard is next touched.

- [x] **T2 Drizzle + Postgres data layer (D1)**
  - `brew install pgvector`. Create `interview_dev` and `interview_test` databases with `vector` and `pg_trgm`.
  - Write a Drizzle schema in `lib/db/schema/*` matching `supabase/schema.sql`, plus:
    - attribution columns on `problems`: `source`, `source_url`, `source_id`, `license`, `original`;
    - an HNSW index in place of IVFFlat.
  - Migrations live in `drizzle/`. Add `db:generate`, `db:migrate` and `db:seed` scripts.
  - `lib/db/client.ts` uses postgres-js for both local and Neon URLs.
  - Port `app/src/lib/db/*` and every `supabaseAdmin()` call (routes, problem cache, selector, scripts) to Drizzle repository functions that take `userId`. Then remove supabase-js, `app/src/lib/supabase/*` and `supabase/schema.sql`.
  - Vitest integration project on `interview_test`: migrate once, truncate between tests. Add an "A cannot read B" test for interviews, transcripts, resumes and submissions.
  - Update `env.ts` to require `DATABASE_URL` and drop the Supabase variables.
  - **Handoff (T2, commit 8c8ee7c)**
    - **Built:**
      - Drizzle 0.45 + postgres-js 4 + drizzle-kit 0.31. Schema in `lib/db/schema/{enums,users,problems,interviews}.ts`. Tables: `users`, `resumes`, `problems`, `user_problem_history`, `interviews`, `transcripts`, `code_submissions`, `feedback`. Enums: `interview_type`, `interview_status`, `problem_difficulty`, `speaker_role`. Same columns, indexes, checks and cascades as the old `schema.sql`.
      - `problems` gained `source_url`, `source_id`, `license` (SPDX), `original` (bool, default false). The embedding is `vector(512)` (`EMBEDDING_DIMENSIONS`) with an HNSW `vector_cosine_ops` index. The old `external_id`/`url` fields map to `source_id`/`source_url`.
      - Migrations in `drizzle/`: `0000_extensions` (vector, pg_trgm, hand-written), `0001_initial_schema` (generated), `0002_users_updated_at_trigger` (hand-written).
      - `lib/db/connection.ts`: `createDb(url)`, `isLocalDatabaseUrl`, `databaseName` (not server-only). `lib/db/client.ts`: `getDb()` / `closeDb()` (server-only, one pool on `globalThis`). `lib/db/migrate.ts`: `runMigrations(url)`.
      - Repo functions (all user-owned ones take `userId` first):
        - `repo/users.ts`: `getUser`, `upsertUser`, `updateUser`, `deleteUser`.
        - `repo/resumes.ts`: `createResume`, `getResume`, `listResumes`, `getLatestResume`, `updateResume`, `deleteResume`.
        - `repo/interviews.ts`: `createInterview`, `getInterview`, `listInterviews`, `updateInterview`, `insertTranscriptTurn`, `getTranscript`, `insertCodeSubmission`, `listCodeSubmissions`, `getFeedback`, `insertFeedback`, `getRecentWeakTags`.
        - `repo/problems.ts`: `getProblem`, `getProblemTestCases`, `listProblems`, `countProblems`, `latestProblemCreatedAt`, `matchProblems` (replaces the `match_problems` RPC), `getSeenProblemIds`, `recordProblemsShown`, `recordProblemAttempt`.
        - `repo/ids.ts`: `isUuid`.
      - All routes, `problems-cache.ts`, `problem-selector.ts`, `embeddings.ts`, `auth.ts` and the seed/backfill scripts are ported. `scripts/migrate-add-github-columns.ts` is deleted (the schema has those columns). Seed scripts now write attribution (ICC rows get `Apache-2.0`).
      - supabase-js, `@supabase/ssr`, `app/src/lib/supabase/*`, `app/src/lib/db/*` and `supabase/schema.sql` are removed. `publicEnv()` is removed (it only held Supabase vars).
      - Vitest projects `unit` and `integration` (`*.int.test.ts`). 51 tests: 25 unit, 15 repo basics (`lib/db/repo/repo.int.test.ts`), 11 "A cannot read or write B" (`lib/db/repo/ownership.int.test.ts`) for interviews, transcripts, resumes, code submissions, feedback and problem history.
      - CI has a `pgvector/pgvector:pg17` service; it runs `db:migrate` on `interview_ci` and the integration tests on `interview_test`.
    - **Contracts for T3+:**
      - Env: `DATABASE_URL` (required; `databaseUrl()` in `env.ts` validates only it, `serverEnv()` also requires it), `TEST_DATABASE_URL` (name must end in `_test`), `SEED_ALLOW_REMOTE=1` (lets `db:seed` hit a non-local DB). TLS is `require` for any non-local host unless the URL has `sslmode`. A Neon `-pooler` host turns prepared statements off.
      - Routes and services call `lib/db/repo/*` only. Scripts can't import the repo (it is server-only): they use `scripts/lib/db.ts` (`openScriptDb`, `requireDatabaseUrl`, `replaceProblemsForSource`) plus the schema.
      - Child rows are owned through `interviews.user_id`. Repo reads join `interviews`; writes return `null` and write nothing if the interview isn't the caller's. A foreign, unknown or non-UUID id gives `null`/`[]`, and routes answer 404. The old 403 "Forbidden" for another user's interview or resume is now 404.
      - Column keys are snake_case in TS so API JSON is unchanged. Timestamps are `Date` in code, ISO strings in JSON (client types: see `ResumeJson` in `ResumeUpload.tsx`).
      - Schema change flow: edit `lib/db/schema/*` → `pnpm db:generate` (or `drizzle-kit generate --custom` for raw SQL) → `pnpm db:migrate` → commit the migration. Add an ownership test for every new user-owned table.
    - **Run & verify:** `pnpm db:migrate && pnpm db:seed && pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build`. `pnpm test:unit` / `pnpm test:integration` run one project. `TEST_DATABASE_URL= pnpm test` skips integration.
    - **Gotchas:**
      - The Homebrew pgvector bottle only ships for Postgres 18/19. pgvector 0.8.7 was built from source into Postgres 17 (`make PG_CONFIG=/opt/homebrew/opt/postgresql@17/bin/pg_config install`). A `brew upgrade postgresql@17` may drop it; rebuild with the same command (also in `docs/01-data-layer.md`).
      - `.env.local` now has `DATABASE_URL` (interview_dev) and `TEST_DATABASE_URL` (interview_test); the empty Supabase lines are gone. Vitest reads only `TEST_DATABASE_URL` from `.env.local`.
      - postgres-js v4: pass arrays through Drizzle helpers (`inArray`, `notInArray`, `arrayOverlaps`, `arrayContains`). A JS array interpolated into a raw `sql` template expands to a list of params, not one array param.
      - Smoke: without a session, Clerk's `auth.protect()` in `proxy.ts` answers API routes with a 307 to `/sign-in`, not a 401 (unchanged from before). The Clerk webhook was checked end to end with a locally signed svix event: it upserted a user into `interview_dev`. With the real `.env.local` it returns 500 until `CLERK_WEBHOOK_SIGNING_SECRET` is set (T3).
      - `lib/services/skill-memory.PROTOTYPE.html` is an untracked file that isn't mine; I left it alone.

- [x] **T3 👤 Neon + Vercel production setup**
  - Ritik creates (or approves) a Neon project in the region closest to Mumbai, and a Vercel project.
  - The thread sets the Vercel function region to `bom1` (`vercel.json`), documents the env vars, runs migrations on Neon, and adds `pnpm db:migrate` to the deploy flow.
  - Clerk webhook signing secret set, and the webhook verified end to end.
  - Done when a preview deploy signs a user in and the user row appears in Neon.
  - **Progress (T3, part 1; not done yet)**
    - **Built:** `vercel.json` (region `sin1`, build runs `pnpm db:migrate && pnpm build`), `docs/DEPLOY.md` (Neon, Vercel, env table, Clerk webhook, verify steps), `pnpm webhook:smoke <url>` (signed `user.created` + `user.deleted`), `migrationDatabaseUrl()` (prefers `DATABASE_URL_UNPOOLED`). The Clerk webhook now needs only `CLERK_WEBHOOK_SIGNING_SECRET` (`clerkWebhookSecret()`), not the full `serverEnv()`. Node `26.x` and pnpm are pinned in `package.json`.
    - **Region change:** Neon has no Indian region, so the database goes in AWS Singapore and Vercel runs in `sin1`, not `bom1`. Reasons are in `docs/DEPLOY.md`.
    - **Done 12 Dec:** Neon `interviewai` (Singapore, PG 17) with `main` + `preview` branches, both migrated. Vercel project `interviewai`, linked to GitHub (push to `main` = Production deploy), env vars set for Production and Preview, Preview protected with an automation bypass secret. Production: https://interviewai-liart-pi.vercel.app. Both builds ran `db:migrate` on their own branch.
    - **Left for Ritik:** add the two Clerk webhook endpoints and give their signing secrets; then the thread sets `CLERK_WEBHOOK_SIGNING_SECRET`, redeploys, runs `pnpm webhook:smoke`, and a real sign-up on the preview must create a row in Neon `preview`. R2 keys are still missing (resume upload and semantic problem selection fail until set).
    - **Gotcha:** iCloud offloaded repo and `.git` files on 11 Dec and every git and build command hung until they were downloaded again. Move the project out of iCloud Drive.
  - **Handoff (T3 done 16 Dec, commits 6bde6cf, f537087, 9964e72)**
    - Real sign-up on the preview created its row in Neon `preview` (and in `main`, see below). `pnpm webhook:smoke` returns 200 on Production and Preview.
    - Every deploy from T5 to 15 Dec had failed: `next build` type-checks `e2e/`, which imports `/executor`, and `/executor` is not uploaded. `.vercelignore` now leaves out `/e2e`, `playwright.config.ts`, `.next-e2e` and build caches.
    - Clerk's Preview endpoint uses the alias `interviewai-preview-rm.vercel.app`. `…-git-main-…` points at Production because `main` is the production branch. Move the alias after each preview deploy (`docs/DEPLOY.md`).
    - Free LLMs: all six tasks run on Groq through `AI_MODEL_*` (providers `groq` and `google` added in `lib/ai/models.ts`). The Anthropic and OpenAI accounts have no credit, so embeddings fail and problem selection uses keyword search.
    - R2 bucket `interviewai-resumes` is set on Vercel and tested (put/get/delete).
    - **Known:** Production and Preview share one Clerk dev instance, so a sign-up fires both endpoints and lands in Neon `main` too. Split the instances when Clerk production (custom domain) is set up at launch.

- [x] **T4 👤 Executor service on an isolated VM (D5)**
  - `executor/` folder: a small Node HTTP service (Fastify or plain `node:http`) with:
    - shared-secret auth;
    - a BullMQ queue on local Redis, with concurrency control;
    - one execution per submission that runs all test cases through a per-language stdin harness for C++, Java, Python and JavaScript;
    - limits for CPU time, wall time, memory, process count, output size and file size.
  - Infra scripts in `infra/executor/`: cloud-init or bash for Ubuntu with Piston, Redis and the service; a firewall with no egress where only the app can reach the API; a weekly rebuild note.
  - App side: `lib/executor/remote.ts` implements the same `RunFn` and judge contract against `EXECUTOR_URL` + `EXECUTOR_SECRET`, chosen by env. The Piston-direct path stays for dev.
  - Write the §10.3 sandbox security suite as a script (`pnpm executor:security`) and record the results in `docs/NOTES.md`.
  - 👤 Ritik creates the VM (DigitalOcean BLR1 or AWS Mumbai) and provides SSH access.
  - **Progress (T4, part 1; not done yet)**
    - **Built:** `executor/` service (`node:http`, bearer secret, BullMQ on Redis with an in-memory fallback, 429 when full, Zod-validated requests). Python and JavaScript run all tests in ONE Piston job through harnesses in `executor/harness/` (per-test child process, time, output and memory caps, stop after 3 limit hits). C++ and Java make one Piston call per test because Piston recompiles each call; the first test compiles and a compile error ends the run. Wire contract is `lib/executor/protocol.ts`; `lib/executor/remote.ts` + `select.ts` implement the same `RunFn`/judge contract (`judgeBatch`) and the run route picks the executor when `EXECUTOR_URL` + `EXECUTOR_SECRET` are set, else Piston direct via `PISTON_URL`.
    - **Infra:** `infra/executor/` has `setup.sh` (Piston in Docker, Redis, Caddy TLS, systemd unit), `deploy.sh`, `lockdown.sh` (no egress, firewall, Docker egress drop) and a README with the weekly rebuild. Scripts pass `bash -n` but have **not been run on a real VM**.
    - **Security suite:** `pnpm executor:security` has all 20 §10.3 cases (`--only a,b`, `--notes` appends to `docs/NOTES.md`). Only the safe cases were run, against a local fake Piston. The full run needs the VM.
    - **Commands:** `pnpm executor:dev`, `pnpm executor:build` (bundle to `executor/dist`). Local try-out: `pnpm tsx executor/dev/fake-piston.ts` (NOT a sandbox). Redis test: `TEST_REDIS_URL=redis://127.0.0.1:6390 pnpm test`.
    - **Left for Ritik:** create the VM and DNS name, give SSH access, then the thread runs setup, deploy and lockdown, sets `EXECUTOR_URL`/`EXECUTOR_SECRET` on Vercel, runs `pnpm executor:security --notes`, fixes what fails and ticks the box. Decision for you: Vercel has no fixed IPs, so `APP_CIDRS=any` leaves 443 open with the secret as the only gate (details in `infra/executor/README.md`).
    - **Unverified assumptions to check on the VM:** Piston `PISTON_LIMIT_OVERRIDES` keys and language names (`javascript`, `c++`), package names (`node`, `gcc`), and that `max_run_timeout` of 320 s is accepted.
  - **Progress (T4, part 2, 16 Dec; done except Ritik's in-app check)**
    - **VM:** AWS EC2 `interviewai-executor` (`c7i-flex.large`, 2 vCPU / 4 GB, Ubuntu 24.04) in **ap-southeast-2 (Sydney)**, not Mumbai. Elastic IP `52.63.125.39`. Host name `52-63-125-39.sslip.io` (no DNS record needed; it changes if the IP does). SSH user `ubuntu`, key `~/.ssh/interviewai-executor.pem`. Move to `ap-south-1` at a weekly rebuild.
    - **Ran on the VM:** `setup.sh`, `deploy.sh`, `lockdown.sh` with `ADMIN_CIDR=0.0.0.0/0 APP_CIDRS=any`. SSH is limited by the AWS security group instead (22 from Ritik's IP only, 443 from anywhere, 80 closed), because his Jio IP changes; update that rule when SSH times out.
    - **Fixes:** `setup.sh` used Piston override keys that don't exist (`max_run_timeout`), which made Piston exit on start; it now uses `run_timeout` + `run_cpu_time`. `gpg --batch --yes` so setup can re-run. `lockdown.sh` dropped the host's traffic to Piston on `docker0` (every run failed with "Piston unreachable"); it now allows host → containers and drops container → host. Checked from inside the Piston container: internet, host ports and the AWS metadata endpoint are all unreachable. The security suite's env check allows `PISTON_LANGUAGE`, which Piston sets on every job (the language name).
    - **Result:** `pnpm executor:security` 20/20 (`docs/NOTES.md`). `EXECUTOR_URL` and `EXECUTOR_SECRET` set on Vercel for Production and Preview. The secret lives only in `/etc/executor.env` on the VM and in Vercel.
    - **Verified 16 Dec:** Ritik ran and submitted on production; the executor judged all tests and Submit returned a score with notes. Production had no problems; the 3 `db:seed` problems were inserted into Neon `main` (no dev user). Hard has none yet (T15).

- [x] **T5 Observability: Sentry, PostHog, smoke e2e**
  - Sentry for server and client, with PII scrubbing. PostHog for funnels: sign-up, first session, first run. No resume or transcript text in any event.
  - Both skip cleanly without keys.
  - Playwright set up, with a smoke test: sign in through a Clerk test user → start a coding session → run code against a stubbed executor.
  - **Handoff (T5, commit a75b3bc)**
    - **Built:**
      - Sentry 11 (`@sentry/nextjs`): `instrumentation.ts` (Node/edge init + `onRequestError`), `instrumentation-client.ts` (browser + `onRouterTransitionStart`), `sentry.{server,edge}.config.ts`, `withSentryConfig` in `next.config.ts` (import from `@sentry/nextjs/config` in v11). All `error.tsx` / `global-error.tsx` call `Sentry.captureException`. Shared options in `lib/observability/sentry-options.ts`; scrubbing in `lib/observability/scrub.ts` (details in `docs/NOTES.md` → Observability). No session replay.
      - PostHog: funnel events are server-side only via `captureServerEvent(userId, name, props)` (`lib/analytics/server.ts`, sent in `after()`). Schemas in `lib/analytics/events.ts`: `user_signed_up` (webhook or `ensureUser()`), `interview_started` (`POST /api/interviews`), `code_run` (`POST /api/problems/execute`). Browser (`lib/analytics/client.ts`): pageviews + `identify(clerkUserId)` from `AnalyticsIdentify` in the root layout; autocapture/recording/surveys off, text masked, URL queries cut.
      - **Bug fixed:** `POST /api/interviews` used `requireUserId()`, so creating an interview failed on the `users` FK until the Clerk webhook had run (it is still not configured). It now calls `ensureUser()`. `ensureUser()` had no callers before.
      - Playwright 1.66 + `@clerk/testing`: `pnpm test:e2e`, `playwright.config.ts`, `e2e/`. Passes locally (about 30–60 s).
    - **Contracts for T6+:**
      - New analytics event = add a strict schema to `EVENT_SCHEMAS` (enums, numbers, booleans only) and call `captureServerEvent`. Never put text from the user, resume, transcript or code in a property.
      - Don't add `extra` or request bodies to Sentry events; `scrubEvent` deletes them anyway.
      - The e2e test stubs `/api/problems/select` in the browser and keys on the problem title, the `Start session` and `Run` buttons, `.monaco-editor` and the `Tests: N/M passed` text. T6 changes the coding routes: keep the spec passing (update `e2e/coding-smoke.spec.ts` and the seed in `e2e/global-setup.ts`, e.g. add `hidden` tests).
    - **Run & verify:** `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm test:e2e`. One-time: `pnpm exec playwright install chromium`.
    - **Left for Ritik (optional, nothing breaks without it):** create a Sentry project (Next.js) and a PostHog project (pick US or EU), then on Vercel set `NEXT_PUBLIC_SENTRY_DSN` (Production + Preview), `NEXT_PUBLIC_POSTHOG_KEY` + `NEXT_PUBLIC_POSTHOG_HOST` (Production only), and for source maps `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`. Then build the funnel in PostHog. Neither vendor has been checked with real keys.
    - **Gotchas:**
      - `next dev` adds `.next-e2e/types/**` to `tsconfig.json` when it starts with `NEXT_DIST_DIR=.next-e2e`; those lines are committed so the file stays clean.
      - `next dev --hostname 127.0.0.1` breaks Next 16's internal proxy ("Failed to proxy http://localhost:3100"); the config uses `localhost`.
      - `@clerk/testing` loads `.env.local` into the Playwright process. The web server env in `playwright.config.ts` sets the DB, executor, Sentry, PostHog and LLM keys explicitly, so `.env.local` can't switch them on.
      - iCloud made `"* 2.ts"` copies in `.next/types/`, which broke `tsc`. Delete them if typecheck reports duplicate identifiers there.
      - The e2e is not in CI (needs Clerk dev keys as GitHub secrets).

- [x] **T6 Secure the coding round with server-owned problems**
  - `/api/problems/evaluate`, `hint` and `followup` take a `problemId` and load the problem from the DB. They ignore client-sent problem text.
  - Visible and hidden test split on problems (`test_cases` gets `hidden: boolean`). Hidden inputs and outputs are never returned to the client.
  - Evaluation combines the judge result (computed in code) with the LLM's quality notes.
  - Exit check for M0: 5–10 friends can finish a technical screen and a coding session end to end.
  - **Handoff (T6, commits 3e34392 format-only, 57ac500)**
    - **Built:**
      - `lib/coding/tests.ts` (pure, unit-tested): `isHidden` (a missing flag counts as hidden, so unflagged imports leak nothing), `visibleTests`, `examplesFor`, `withVisibility` (seed helper), `redactJudgeResult`, `scoreFromJudge`, `judgeSummaryForModel`, `toPromptProblem`, and the `Evaluation` response type.
      - `getProblemForGrading(id)` in `lib/db/repo/problems.ts` is the one loader for execute, evaluate, hint and followup. `getProblemTestCases` was removed.
      - **Run** (`/api/problems/execute`) checks the visible tests only. **Submit** (`/api/problems/evaluate`, body `{ problemId, code, language, interviewId? }`) judges every test. Hidden results are `{ hidden: true, passed, status }`, and the combined stdout/stderr is dropped (user code can echo its stdin). The submission row stores pass counts and `eval_summary`, with stdout/stderr left empty for the same reason.
      - Score = `round(100 × passed / total)` in code; `null` when the problem has no tests. The LLM (`reviewSubmission`, task `evaluate`) writes only complexity, code quality and suggestions. It never sees hidden tests, only a status summary such as "Passed 1 of 3 tests (failed: 2 wrong answer)". If it fails, Submit still returns the score with `notes: null`.
      - Hint and followup take `{ problemId, ... }`, Zod-validated (code ≤ 64 KB, history ≤ 40 turns of ≤ 4000 chars). Their prompts get the title, description and visible examples only.
      - Migration `0003_test_case_visibility` (data only): unflagged tests get `hidden`, with the first visible and the rest hidden. `db:seed` makes 2 tests visible per problem; `seed-github-problems` makes 1 visible.
      - Selection: if embeddings fail, `selectProblems` falls back to keyword search over the bank. The session page no longer falls back to `/api/problems` (live LeetCode/Codeforces), because those problems can't be graded. Selected problems carry `examples` from visible tests.
      - The session page's language list now matches D6 (python, javascript, java, cpp); the executor rejects anything else anyway.
    - **Contracts for T7+:** any route or prompt that uses a stored problem goes through `getProblemForGrading` and `toPromptProblem`/`examplesFor`. Never return `test_cases`, `solution_code` or a raw `JudgeResult` that includes hidden tests; use `redactJudgeResult`. New problems should set `hidden` on every test.
    - **Run & verify:** `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build && pnpm test:e2e`. The e2e now also clicks Submit and checks score 100/100, "All tests: 3/3 passed (1 hidden)", that the request body has only `code, interviewId, language, problemId`, and that the hidden input is absent from the response.
    - **Known limit:** a user can still learn one bit per Submit about hidden inputs (pass/fail, or status, conditioned on the input). Every judge has this; rate-limit Submit if it matters later.
    - **Left for Ritik (M0 exit check):** 5–10 friends finishing a technical screen and a coding session end to end. In production this needs T4's executor VM (Run/Submit answer 503 without it) and Anthropic credit or `AI_MODEL_EVALUATE`/`HINT`/`FOLLOWUP` pointed at OpenAI (without it, Submit gives the score with no notes, and hints fail).
    - **Gotcha:** iCloud again made dataless `"* 2.*"` copies in `.next/`, and `tsc` hung reading them. `find .next .next-e2e -name "* [0-9]*" -delete` fixed it. The first e2e run failed once on Clerk sign-in (network); a rerun passed.

### M1 · Voice v2: resume and project round

- [x] **T7 Interview round engine (state machine)**
  - `lib/interview/round.ts`: a deterministic state machine with phases (intro → project deep-dive ×2 → CS fundamentals ×2 → wrap-up), a time budget per phase, questions left, and idle rules (20 s nudge, 60 s check-in, 3 min end).
  - The LLM phrases questions within the current phase only.
  - Running interview state summary: questions asked, claims made, open probes. Each turn sends the state, the last 6 turns and a stable system prompt (for prompt caching).
  - Pre-session context pack: resume digest of about 800 tokens, 3–5 project cards, top weak skills, round plan.
  - Unit tests for phase transitions, time overrun and idle handling. The current text/HTTP interview uses this engine, so it works before the voice work lands.
  - **Handoff (T7, thread sess_e05dc4f3)**
    - **Built (`lib/interview/`):**
      - `round.ts` (pure, takes `now`): `buildRoundPlan(type, { projectNames, weakSkills })`, `startRound`, `candidateSpoke`, `nextInterviewerTurn` → `{ state, directive }`, `interviewerTurnDone`, `checkIdle`, `nextIdleInSec`, `IDLE_LINES`, `ENDING_LINES`. Technical screen: intro 2 min/2 turns, two projects 5 min/4 turns each, two fundamentals 3 min/3 turns each, wrap-up 2 min/2 turns = 20 min; hard cap 25 min. A phase ends when its turns or its time run out. Past 18 min the round jumps to wrap-up (`overrun: true`). Past 25 min the next turn or idle check closes it (`time_cap`). Coding has a placeholder plan (intro, problem 38 min, wrap-up) for T14 to replace.
      - Idle: the silence clock starts when the interviewer's turn is saved and keeps running through the nudge. 20 s nudge, 60 s check-in, 3 min end, each once; a late check jumps to the right level. Nudge, check-in and endings are fixed lines (no model call), saved as AI turns.
      - `context-pack.ts`: `buildContextPack` = resume digest (summary + skills, cut at a sentence to 3,200 chars ≈ 800 tokens), up to 5 project cards, top 5 weak tags (`getRecentWeakTags`), and the plan. Projects 1–2 become the deep-dive topics; fundamentals areas come from weak tags first, then DBMS → OS → networks → OOP → DSA.
      - `prompt.ts`: `buildSystemPrompt(pack)` depends only on the pack, so it is the same string every turn (tested). `buildTurnMessages` sends the last 6 turns (merged so roles alternate) plus a `<controller>` block with the state (plan progress, questions asked, claims, open probes) and the directive. Candidate text is wrapped in `<candidate>`, and the app's tags inside it are neutralised.
      - `summary.ts` + `summarizeTurns` (`interviewer.ts`): claims and open probes cover turns that have left the 6-turn window, batched (runs once ≥ 4 such turns are pending, so about every 4 turns), from the route's `after()`. Questions asked are recorded in code in `round_state.questions`.
      - `interviewer.ts`: `streamInterviewerTurn` with the system prompt marked as an Anthropic cache breakpoint. `projects.ts`: `extractProjectCards` for resumes parsed before T7.
      - `session.ts` (transport-free, for T11's worker too): `runTurn(userId, interview, { action }, now)`, `ensureContextPack`, `refreshSummary`.
    - **Data:** migration `0005_round_engine`: `interviews.context_pack`, `round_state`, `round_summary` and `resumes.projects` (jsonb). New uploads get project cards from the parse call; older resumes get them once when an interview builds its pack. Repo: `setContextPack`, `saveRoundState(userId, id, state, expectedSeq, patch)` (conditional on `round_state.seq`, so a double submit gets 409 and writes nothing), `saveRoundSummary` (never goes backwards).
    - **Route:** `POST /api/interviews/[id]/conversation` takes `start | message(text ≤ 4000) | idle` (Zod). Start and message stream text with `X-Round-Phase` and, on the closing turn, `X-Round-Ended: completed | time_cap`. A repeat start (reload) replays the last AI turn. Idle answers JSON `{ action, text, ended, nextIdleInSec }`. When the engine ends the round it sets `status = completed` and `ended_at`. `POST /api/interviews` builds the pack for technical screens; the route builds it lazily otherwise. `lib/services/voice-interview.ts` is gone.
    - **UI:** the session page asks the server about silence at 20 s, 60 s and 3 min while listening, speaks the nudge, check-in or ending, and goes to the feedback page when the server closes the round.
    - **New AI task `summary`** (`AI_MODEL_SUMMARY`). Locally `groq:openai/gpt-oss-120b`. **Not set on Vercel yet:** until it is, the summary call falls back to Anthropic and fails quietly (claims and open probes stay empty; the interview still works).
    - **Tests:** `round.test.ts` (transitions, overrun, hard cap, idle), `context-pack`, `summary`, `prompt` unit tests; `lib/db/repo/round.int.test.ts` (conditional saves, A cannot write B) and `lib/interview/session.int.test.ts` (full round to completion, idle end, hard cap, conflict, replay, pack extraction, summary) with the models mocked. A live smoke on Groq gpt-oss-20b kept to the phases and used the project cards.
    - **For T8+:** `round_state.questions[].turn` gives the transcript turn index and phase of each question; `ended.reason` tells an idle or time-capped interview from a finished one. **For T11:** call `runTurn` per event; the worker supplies `now`, and the idle check uses VAD silence instead of the client timer. **For T12:** the hard cap is enforced only when a request arrives; an abandoned tab with no requests stays `in_progress` until a sweep calls `checkIdle`.

- [x] **T8 Rubric reports v2 with cited turns**
  - `rubrics` and `rubric_scores` tables. Rubric definitions with 1–4 anchors per item for the technical screen and the coding round.
  - The report model returns per-item scores and claims, each citing transcript turn IDs. Code checks that every quoted span exists and drops claims that fail. The total is computed in code. Temperature 0.
  - Report page shows the rubric, the cited evidence and "insufficient evidence" for empty or off-topic interviews. Users can flag a wrong claim.
  - "Ask the interviewer about this report" chat, grounded in the transcript and the report.
  - Tests: quote verification, total calculation, and prompt-injection fixtures from §10.5 (with a mock model).
  - **Handoff (T8, written 22 Dec from commit `0832ead`, merged in `d0e8ae9`)**
    - Data: migration `0005_rubric_reports` adds `rubrics`, `rubric_scores` and `report_flags`. `code_submissions.kind` separates Run from Submit. `feedback` gets `rubric_id`, `insufficient_evidence`, `injection_suspected` and `claims_total`/`claims_dropped`.
    - Logic in `lib/report/`: rubric definitions with 1–4 anchors (`rubrics.ts`), evidence refs `T<n>` (turns) and `S<n>` (submissions) (`evidence.ts`), quote checks (`verify.ts`), weighted total in code (`score.ts`), temperature 0. `service.ts` is the entry point.
    - Report page shows rubric items, cited quotes with turn excerpts, the insufficient-evidence state, claim flags (`/feedback/flags`) and the ask-the-interviewer chat (`/feedback/chat`).
    - Tests: `lib/report/*.test.ts`, `lib/db/repo/reports.int.test.ts` (ownership), `e2e/report.spec.ts`.

- [x] **T9 Evaluation harness (golden set)**
  - `evals/`: a runner that grades a set of transcripts N times, reports per-item agreement with hand grades, score spread, and quote-validity rate. Results go to `docs/NOTES.md`.
  - Seed with 10 synthetic transcripts covering strong, weak, empty, Hinglish and injection cases. Ritik hand-grades them later, aiming for 30.
  - `pnpm eval:reports` script. It is not part of CI because it needs live keys.
  - **Handoff (T9, branch `feat/t9-evals` stacked on the unmerged `feat/t8-reports`; worktree `~/code/ai-interview-t9`)**
    - **Built:** `evals/golden/reports/*.json`: 10 synthetic cases (strong, average, weak, empty, off-topic, a Hinglish twin of the strong screen, grader/resume/code-comment injection, a strong coding round) with **draft** hand grades. `evals/lib/golden.ts` (Zod schema, loader, `toReportInput`, hand totals with `computeTotal` and the judge score), `evals/lib/metrics.ts` (agreement, spread, stability, quote validity, flags, twin gap), `evals/lib/markdown.ts`, `evals/run-reports.ts`. Format and grading steps in `evals/README.md`.
    - **Run:** `pnpm eval:reports [--runs 3] [--only a,b] [--model provider:model] [--notes]`. Runs under `tsx --conditions=react-server` so the `server-only` report modules load. One call at a time, with a wait-and-retry on rate limits (Groq's tokens-per-minute cap failed 9 of 30 runs before that). Raw reports plus every dropped claim and its reason go to `evals/results/` (gitignored).
    - **Tests:** `evals/golden.test.ts` validates the set and checks that the hand flags (injection, insufficient evidence) match what the report code decides offline; `evals/lib/metrics.test.ts` covers the metrics and Markdown.
    - **First result** (in `docs/NOTES.md`, `groq:openai/gpt-oss-120b`, 3 runs): 66% exact / 88% within-one item agreement with the drafts, 83% quote validity, flags 97–100%. **Bug for T8:** the model shortens quotes with "..." or translates Hinglish, the quote check drops every claim, and a strong interview scored 0 in 1 of 3 runs. The fix is described in `docs/NOTES.md`.
    - **Not run:** `pnpm build` and the integration tests (Turbopack does not build in a worktree, and the shared `interview_test` DB has main's migration 0005, which clashes with T8's). Neither covers `evals/`.
    - **Left for Ritik:** hand-grade the 10 cases (replace `"grader": "draft"`), add cases toward 30, then rerun `pnpm eval:reports --notes`. Merge T8 (renumbered to 0006) before this branch.

- [x] **T10 👤 STT/TTS bake-off kit**
  - `tools/bakeoff/`: a recording page that captures 20 prompts per speaker (laptop and phone mic), and scripts that send each recording to Sarvam Saaras v4, Deepgram Nova-3 and ElevenLabs Scribe.
  - Computes WER, tech-term recall (the ~300-term list from §10.4, stored in `evals/tech-terms.txt`) and number accuracy. Produces a TTS A/B listening page (Bulbul v4 Flash vs one alternative).
  - Measures end-of-speech → first-audio latency from India.
  - 👤 Ritik records about 20 people and adds the vendor keys. The thread writes the result table and recommends vendors in `docs/NOTES.md`. Ritik confirms the pick (closes D4).
  - **Handoff (T10, kit built; vendor runs and the pick still open)**
    - **Built:** `tools/bakeoff/` (runbook in its README). `pnpm bakeoff:record [--https]` serves the recording page (20 prompts from `prompts.ts`, 16 kHz WAV, consent, self-delete), `/refs` (admin: type free-answer references) and `/listen` (blind TTS A/B). `pnpm bakeoff:stt | bakeoff:latency | bakeoff:tts | bakeoff:report [--notes]`. Each prints cost and needs `--yes`; results are cached in `tools/bakeoff/data/` (git-ignored). `evals/tech-terms.txt` has ~300 terms in topics.
    - **Scoring** (`tools/bakeoff/lib/`): shared normaliser (number words, big-O and powers, British spelling, Devanagari transliteration), WER, loose Hinglish WER, tech-term recall, number accuracy. 32 unit tests, including a fake Deepgram WebSocket.
    - **Not done:** no keys and no recordings, so no vendor has been called. The API parameters come from the vendors' docs (19 Dec) and may need a fix on first real call (README "Notes and limits"). The decision rule for the pick is written in `docs/NOTES.md` before any data.
    - **👤 Ritik:** add `SARVAM_API_KEY`, `DEEPGRAM_API_KEY`, `ELEVENLABS_API_KEY`, `ELEVENLABS_TTS_VOICE_ID` to `.env.local`; record about 20 people; type the free-answer references; run the scripts; confirm the pick (closes D4).
    - **For T11:** reuse `vendors/stt.ts` stream adapters (URL, auth header, finalize message, event parsing) as the starting point for the custom STT plugin; finalize on our VAD, as the latency test does.
    - **Closed 19 Dec (Ritik):** ElevenLabs for STT and TTS (D4), English-only interviews (D9). The 20-person bake-off was skipped; the 20-user MVP test replaces it, using T11's per-turn timings and saved transcripts. Keys for all three vendors are in `.env.local`, and a live smoke test passed on all of them (results in `docs/NOTES.md`). Rerun the kit (`pnpm bakeoff:*`) whenever a vendor change is on the table.

- [x] **T11 👤 LiveKit voice agent worker**
  - `agent/` package using `@livekit/agents` (Node): room join, Silero VAD with the turn detector, barge-in, backchannel handling ("hmm", "haan", "acha" must not stop the AI), short first sentence, streaming of LLM output to TTS at sentence boundaries, cached filler audio.
  - English only (D9). Keep the backchannel list above, and make sure Hindi fillers in an English answer do not end the turn or produce junk text.
  - Custom STT and TTS plugins for the T10 winners over WebSocket. If the Node plugin work goes past about 4 evenings, stop and report so Ritik can decide on a Python worker (plan §4.1).
  - The interview logic comes from T7's engine. The worker stays thin.
  - Writes transcripts per turn and per-turn timings (VAD end → STT final → LLM first token → TTS first byte) into a `voice_turn_metrics` table.
  - Token endpoint in the app (`/api/voice/token`) checks ownership and the interview status.
  - Infra script for the Mumbai agent VM. 👤 Ritik creates the LiveKit Cloud project and the VM.
  - **Handoff (T11, thread sess_110671ff)**
    - **Built (`agent/`, `@livekit/agents` 1.12 for Node):**
      - `main.ts`: worker registered as `interviewer` for explicit dispatch. Prewarm loads Silero VAD and one ElevenLabs TTS per voice, loads the cached fillers and warms each voice (one at a time, at most every 10 min across processes, because ElevenLabs caps concurrent requests). The entry checks the dispatch metadata, that the room is `interview-<id>`, and loads the interview with the participant identity (the Clerk user id from our signed token) through the normal ownership check; anything else ends the job. Session: ElevenLabs Scribe v3 Live STT (manual commit, flushed by our VAD and turn detector), Flash v2.5 TTS in the interview's voice, LiveKit's multilingual text turn detector, `preemptiveGeneration` off (each reply is an engine write), `userAwayTimeout` off (the engine owns idle), `record: false`, room deleted on close so a rejoin dispatches a fresh worker.
      - `interviewer.ts` (`InterviewerAgent`): `onEnter` → `runTurn('start')` (greeting, or a replay of the last line on reconnect). `llmNode` → `runTurn('message')` per committed turn, on a freshly loaded interview, after the previous reply is saved. The engine's stream feeds TTS, which speaks each sentence as soon as it ends (sentence tokenizer with a 6-character minimum, so the prompt's short first sentence is spoken alone). The generator is always drained, so a barge-in never loses the saved turn. `ttsNode` plays a cached filler ("Hmm.", "Okay.", "Right.", "Mm-hmm.") when no reply audio exists 700 ms after the turn ended. `sttNode` runs `speech-filter.ts`. After each reply: a barge-in cuts the saved AI turn to what was heard (`recordHeardReply`), and the timings go to `voice_turn_metrics`. Idle: VAD silence schedules `runTurn('idle')` at the engine's next deadline, never before 20 s of quiet on both sides; nudge, check-in and ending lines are the engine's. `RoundEngineLLM` is a stand-in model, because LiveKit only runs the reply pipeline when an LLM is set.
      - `lib/voice/fillers.ts`: Devanagari fillers to Latin (`"अच्छा"` → `"acha"`, the rest through `lib/voice/translit.ts`, moved from the bake-off kit), and `classifyUtterance` → empty / thinking / backchannel / speech. While the AI speaks, backchannels ("hmm", "haan", "acha", "okay", "theek hai"...) are dropped before turn-taking, and barge-in needs one real word (`interruption.minWords = 1`), so they never stop it. A thinking filler alone ("umm", "ek second", "matlab") never ends a turn. "haan" or "okay" while the AI listens is a real answer.
      - Participant attributes on the agent for T12: `interview.phase` (phase kind) and `interview.ended` (`completed | idle | time_cap`, set after the goodbye plays, 1.5 s before the worker leaves and the room is deleted).
    - **Not custom plugins:** LiveKit now ships an official ElevenLabs plugin for Node with Scribe v3 Live STT and Flash TTS, so the worker uses it. No Python worker needed. STT/TTS sit behind LiveKit's `stt`/`tts` interfaces, so Sarvam or Deepgram is a swap in `main.ts`.
    - **Data:** migration `0007_voice_turn_metrics`: `voice_turn_metrics` (one row per candidate turn: `vad_end_at`, and ms offsets `stt_final_ms`, `end_of_turn_ms`, `llm_first_token_ms`, `tts_first_byte_ms`, plus `filler_played`, `interrupted`; unique on interview + turn) and `interviews.voice`. Repo: `lib/db/repo/voice.ts` (`upsertVoiceTurnMetric`, `listVoiceTurnMetrics`), `updateAiTurnText` (AI turns only), `InterviewPatch.voice`. `lib/interview/session.ts`: stream results carry `userTurnIndex` and `aiTurnIndex`; `recordHeardReply`.
    - **App:** `POST /api/voice/token` `{ interviewId, voice? }` → `{ serverUrl, roomName, token, voice: { key, name } }`. 401 / 404 (not the caller's) / 409 (not in progress) / 503 (no LiveKit keys). Token: identity = user id, this room only, publish/subscribe/data, 10 min, dispatches `interviewer` with `{ interviewId }`. The voice (`lib/voice/voices.ts`: Payal default, Tripti, Lohi) can change until the interview starts, then the saved one wins.
    - **Engine changes (also help the text route):** interviewer turns use Groq `reasoningEffort: 'low'` (gpt-oss spent its first ~500 ms reasoning) and retry once if the model fails before any text (gpt-oss sometimes returns a tool call). The system prompt asks for a short first sentence and says the interview is in English with Hindi fillers allowed (D9).
    - **Run & verify:** `pnpm agent:download-files` once (turn-detector models, ~470 MB), `pnpm agent:dev`, then `pnpm voice:smoke --yes`: a fake candidate (macOS `say`) runs greeting, answer, a 1.5 s mid-sentence pause, "haan" over the AI, a barge-in, a typed answer and a 20 s silence, and checks the saved transcript and timings. All 13 checks pass; numbers in `docs/NOTES.md` (worker voice-to-voice p50 1.48 s, p95 2.55 s on the Mac). `pnpm agent:build` bundles `agent/dist/` (checks `agent/package.json` against the bundle's imports and the root versions). Unit tests: `lib/voice/*.test.ts`, `agent/agent.test.ts`, `lib/interview/interviewer.test.ts`; integration: `lib/db/repo/voice.int.test.ts`.
    - **Infra:** `infra/agent/` (`setup.sh`, `agent.service`, `deploy.sh`, README): Ubuntu 24.04, Node 22, systemd with a 30 min drain on deploy, SSH-only inbound, secrets in `/etc/interviewai-agent.env`.
    - **👤 Ritik:** (1) create the Mumbai VM (2 vCPU / 4 GB, SSH from your IP only) and run `infra/agent/README.md` steps 1–3, (2) add `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` to Vercel, (3) check the ElevenLabs plan's concurrency limit: each live interview holds one STT and one TTS stream, so it caps parallel interviews in the 20-user test, (4) decide barge-in (below).
    - **Open decision, barge-in speed:** the AI stops 0.6–1.4 s after the candidate starts talking, against the plan's 300 ms. Waiting for one real STT word is what keeps "haan" from stopping it. Options: keep it (free, deterministic); `VOICE_INTERRUPTION_MODE=adaptive` (LiveKit Cloud's audio barge-in model, paid per use, 0.58 s in one run, also passed the "haan" check); or stop on any voice (fast, but backchannels stop the AI, which §10.2 rules out).
    - **For T12:** fetch the token from `/api/voice/token`, join with `livekit-client`, publish the mic, play the agent's audio. Captions: LiveKit's transcription text streams (`lk.transcription`) for both sides. "Type instead": the session accepts text on LiveKit's default chat input (`lk.chat` text stream) and answers it like a spoken turn. Watch the agent's `interview.ended` attribute (or the room being deleted) to go to the feedback page. A rejoin after a drop of more than a few seconds gets a fresh room and worker, which replays the last interviewer line. Laptop speakers: browser echo cancellation must stay on; an echo that STT transcribes as words would barge in.
    - **Seen in the smoke runs, not voice bugs:** with no resume, the interviewer asked for the project's name three turns in a row (the generic project phase says "ask them to name it first"). Worth a look in the prompt before the 20-user test.
    - **Known limits:** turn endpointing (min 500 ms, max 3 s) and the 700 ms filler delay are first guesses to tune on the 20-user recordings (`VOICE_*` env in `.env.example`). The text turn detector waits ~1 s longer after a mid-sentence pause (LiveKit flushes STT later when the text looks unfinished). LiveKit's debug logs contain transcripts: production runs `start` at info level. `lib/interview/session.int.test.ts` idle test still fails as it did on main before T11.

- [ ] **T12 Voice interview UI v2**
  - Rewrite `app/interview/session/page.tsx` on the LiveKit client: interviewer voice picker before the start (Payal, Tripti, Lohi with a short preview each, Payal preselected; D4), mic check, a "use earphones" nudge, live captions, a speaking indicator, "repeat the question", a "type instead" fallback, a 3-minute warm-up option, and a network-quality warning.
  - Reconnect resumes from the last turn index. The old Web Speech flow stays behind a `?legacy=1` flag.
  - Hard session cap and idle end, enforced on the server.
  - Exit check for M1: p50 voice-to-voice under 1.2 s from Jaipur (measured, in `docs/NOTES.md`), and 10 testers say it feels like a real call.
  - **Handoff (T12, thread sess_59b2cb16; built, M1 exit check still open)**
    - **Setup page** (`app/interview/page.tsx`): step 4 "Your interviewer": voice picker (Payal preselected, Tripti, Lohi), each with a play button for a ~5 s preview (`public/voices/<key>.mp3`, rendered once by `pnpm voice:previews --yes`, 228 ElevenLabs characters), and a "Start with a 3-minute warm-up" switch. `POST /api/interviews` takes `voice` and `warmUp` and saves them before the round starts. The mic check and the earphones tip were already on this page.
    - **Session page** (`app/interview/session/page.tsx`): picks `_parts/voice-session.tsx` (LiveKit), or `_parts/legacy-session.tsx` (the old Web Speech flow, unchanged) with `?legacy=1` or when `/api/voice/token` answers 503. `_parts/use-interview-room.ts` holds the LiveKit logic: token, join, mic with echo cancellation, noise suppression and auto gain, interviewer audio, captions from `lk.transcription` (`lib/voice/captions.ts`), agent state from `lk.agent.state`, `interview.phase` and `interview.ended`.
      - UI: status pill and orb driven by the real mic and interviewer levels (speaking / thinking / listening / you're speaking), big caption plus transcript panel, "Warm-up · not scored" badge, "Repeat question", "Type instead" (sends on `lk.chat`), mute, captions toggle, end. Banners: reconnecting, weak connection (LiveKit connection quality poor or lost), interviewer slow to join (with a link to the basic mode), mic blocked or missing (typing still works), "Tap to turn on sound" when autoplay is blocked. Dismissible earphones tip. The clock counts from the round's start, against the planned length. On `interview.ended` (or a 409 from the token route) it goes to the feedback page.
      - Reconnect: LiveKit resumes short drops itself. On a real disconnect (or the room deleted) the page fetches a new token and joins again, with backoff, up to 6 tries. Each join now gets a fresh room `interview-<id>.<nonce>` (`lib/voice/room.ts`): rejoining the same room name after the old worker deleted it dispatched no worker. The new worker replays the last line, and the page reloads the saved transcript, so it carries on from the last saved turn. The old worker skips idle prompts while the candidate is not in its room.
    - **Repeat the question:** RPC `interview.repeat` on the worker (`agent/interviewer.ts` `repeatLast`): says the last full interviewer line again (also after a barge-in), busy while a reply is being made, not saved.
    - **Warm-up** (`lib/interview/round.ts` `WARM_UP_PHASE`, `interviews.warm_up`): a first phase of 3 minutes and up to 3 easy questions, counted in the planned length and the hard cap (23 / 28 min). The prompt opens with it and says it does not count, then starts the interview proper. The report grades from the interviewer turn that ended the warm-up (`scoredFromTurn` in `lib/report/service.ts`); an interview that ends during the warm-up gets "insufficient evidence".
    - **Latency as heard** (`lib/voice/heard-gap.ts`): the page measures end of the candidate's speech → first interviewer audio from the two level meters and posts each gap to `POST /api/voice/heard` → `voice_heard_gaps` (with the connection quality). `pnpm voice:latency [--days 7]` prints p50/p95 heard and the worker's own number. `?debug=1` on the session page shows the live numbers.
    - **Data:** migration `0008_voice_session_v2`: `interviews.warm_up`, `voice_heard_gaps`.
    - **Tests:** unit tests for the warm-up plan, prompts and grading cutoff, captions and the gap meter, room names. `pnpm voice:smoke --yes` (rtc-node fake candidate) now also checks repeat: 14 of 14 pass. New `pnpm voice:browser-smoke --yes` runs the real page in headless Chrome with a fake mic against `pnpm dev` + `pnpm agent:dev`: greeting caption, warm-up badge, spoken answer caption and reply, type instead, repeat, reload (rejoin), `?legacy=1`, end → feedback, saved voice and warm-up, a heard-latency row. 13 of 13 pass.
    - **Numbers so far (Mac → LiveKit Cloud India South, worker on the Mac):** heard in the browser about 2.1–2.3 s; worker p50 1.5–1.7 s. Not the M1 numbers: those need the Mumbai VM and real phones in Jaipur.
    - **👤 Ritik, for the M1 exit check:** (1) Mumbai VM + deploy (T11 handoff), LiveKit keys in Vercel, migrate production; (2) run ~10 interviews from Jaipur on real phones and laptops; (3) `DATABASE_URL=<prod> pnpm voice:latency` and paste the result into `docs/NOTES.md`; (4) ask the 10 testers whether it feels like a real call.
    - **Not tested:** a real network drop (Chrome's offline mode doesn't cut WebRTC, so the smoke test uses a reload), mobile Safari, Android Chrome. The heard gap includes a filler ("Hmm.") when one plays; it can't see a backchannel spoken in a pause between two interviewer sentences.

### M2 · Coding round with voice

- [ ] **T13 Editor events + code snapshots**
  - Monaco change events → debounced diffs (every 3–5 s or on pause) sent over the LiveKit data channel, and to the API when voice is off.
  - `code_snapshots` table. Paste events, large jumps and tab-blur counts recorded as integrity signals.
  - Run and submit results published as agent events.
  - The report shows a code timeline (snapshot scrubber) and integrity notes. It never accuses anyone automatically.

- [ ] **T14 Voice coding interviewer behaviour**
  - Coding round phases in the T7 engine: ask for an approach before code, stay quiet while the user types steadily, speak after about 90 s with no progress, on a failing submission or on "done", then probe complexity and edge cases at the end.
  - The agent sees the latest diff and the run results. It never reveals the full solution, even if asked.
  - 45-minute coding round wired end to end (desktop Chrome).

- [ ] **T15 Problem authoring pipeline**
  - `content/problems/<slug>/`: a statement in Markdown, constraints, examples, a reference solution, a brute-force solution, a test generator, skill tags and a difficulty.
  - `pnpm problems:build` runs the generator, keeps only tests where the reference and brute-force outputs agree (through the executor), and upserts into `problems` with `original=true`.
  - LLM drafting script (Batch API where available) that writes drafts into `content/drafts/` for review. Nothing goes live without Ritik's review flag in the front matter.
  - Ship 10 reviewed problems as the first batch and record counts in `docs/NOTES.md`.

- [ ] **T16 👤 Problem bank to 60–100 (content sprint)**
  - Use T15 to cover the SDE-fresher core: arrays, strings, hashing, two pointers, sorting, stacks, BFS/DFS, binary search and basic DP.
  - Seed in-app problems from T15 and interactive-coding-challenges. Import Codeforces and LeetCode as linked problems (metadata, tags, ratings, URL, "Solve on" link), mapped to our skill tags and difficulty. Remove LeetCode statement ingestion from seeds. Keep `interactive-coding-challenges` with its Apache-2.0 NOTICE.
  - Write the source mapping into `docs/NOTES.md`.
  - 👤 Ritik reviews each problem, about 20–40 minutes each.

- [ ] **T16a LLD round (object-oriented design)** (added 15 Dec: LLD and DB design before launch, HLD stays T35)
  - `problems.kind` gets `lld`. Each LLD problem has original requirements, a fixed public API (class and method names) per language, and a driver per language that reads operations from stdin, calls the user's classes and prints results. This is the one exception to D6's plain stdin/stdout; the executor appends the driver to the user's code. Keep the driver format small so T34 can reuse it.
  - Hidden tests are operation scripts run through the driver, scored in code like T6. Then the LLM grades the design against a rubric (responsibilities, SOLID, coupling, patterns used where they help, extensibility, edge cases), citing code lines. Scores come from code: tests plus rubric items, with the LLM only choosing rubric levels and writing notes.
  - Ends with one "requirement change" follow-up (for example, "add EV charging spots") answered in text, or by voice once T14 exists.
  - Content through the T15 pipeline: 8–10 original problems (parking lot, elevator, LRU cache, library, expense splitter, movie booking, vending machine, rate limiter, snake and ladder), with reference solutions in all four languages. 👤 Ritik reviews each one.
  - Emits evidence for OOP, SOLID and design-pattern skills (T17). Added as a block in the SDE fresher track (T20).

- [ ] **T16b Database design + SQL round**
  - `problems.kind` gets `db_design` and `sql`. A `db_design` problem gives requirements and access patterns; the user writes PostgreSQL DDL. A `sql` problem gives a schema with seed data; the user writes a query.
  - Runner on the executor VM, with no egress, a time limit and a memory limit: a throwaway Postgres per run. Default is PGlite (Postgres compiled to WASM; check its license and limits first), with a real Postgres container as the fallback if PGlite falls short. Never run user SQL against Neon.
  - Checks in code, as hidden tests: the DDL applies cleanly, required tables and columns exist (read from `information_schema`), valid fixture inserts succeed and invalid ones fail (PK, FK, unique, not null, check), and reference queries return the expected rows. `sql` problems compare the result set (order-insensitive unless the problem asks for an order).
  - LLM rubric for `db_design`: normalization (up to 3NF, or justified denormalization), keys, indexes that match the stated access patterns, naming and trade-offs. Same rule as T16a: the score comes from code.
  - Content: 8–10 original schema problems (e-commerce, library, hospital, ride-hailing, banking, social feed…) and 20–30 SQL query problems (joins, group by, window functions, subqueries). 👤 Ritik reviews.
  - Emits evidence for DBMS skills (T17), and pairs with the DBMS concept drills in T19. Added as a block in the SDE fresher track (T20).

### M3 · Skill map, concept drills, two role tracks

- [ ] **T17 Skill taxonomy + evidence + mastery**
  - Tables: `skills` (about 150 nodes with parents and prerequisites, seeded from `content/skills.yaml`), `evidence_events` (append-only) and `user_skill_state`.
  - `lib/skills/mastery.ts`: an Elo/Bayesian update with confidence, weights by signal type (interview probe > MCQ > GitHub signal).
  - Every module emits evidence through one `recordEvidence()` function: coding runs and submissions, and interview rubric items (from T8).
  - Unit tests: solving a problem changes only its tagged skills, and mastery moves in the right direction.

- [ ] **T18 Spaced review (FSRS)**
  - `ts-fsrs` (check its license first). Review items for concept cards and failed problems. Failing an item brings its review date forward.
  - `review_queue` queries, and a "Review" page.

- [ ] **T19 Concept drills**
  - `concept_questions` table (MCQ and short answer, with answers, explanations, skill tags, difficulty, source and license).
  - Authoring pipeline like T15 (`content/concepts/*.yaml`, LLM drafts, review flag). Short answers graded by a cheap model against a rubric, with a "why" explanation. The grade emits evidence.
  - Drill UI: a timed set, feedback after each answer, daily limits for the free tier.
  - 👤 Content target is 300–500 reviewed questions across DSA, DBMS, OS, CN and OOP. The thread ships the pipeline and a first 50.

- [ ] **T20 Tracks + deterministic plan engine**
  - `tracks` and `track_items` tables, with SDE fresher and Frontend tracks of 6–8 weekly blocks each (`content/tracks/*.yaml`).
  - `plans` and `plan_items` tables. `lib/plan/generate.ts`: gap = (required − mastery) × weight, prerequisites respected, the user's weekly hours filled with about 60% gap work, 25% review and 15% stretch, and a voice checkpoint every 1–2 weeks.
  - Regenerated weekly and after each interview. The LLM writes only the "why this week" note.
  - Tests: deterministic for a fixed state, prerequisites respected, exact hours filled.

- [ ] **T21 Onboarding + daily loop + readiness**
  - Onboarding: "What are you preparing for?" (records non-tech demand too), target track, weekly hours, interview date, 18+ confirmation.
  - Home / Today page: today's items, review queue, streak, interview countdown.
  - Readiness per round type with the evidence behind it ("Coding round: 62, ready for service companies…"). Never a "chance of getting hired".
  - Exit check for M3: a new user picks a track and gets a week's plan, and results from drills, coding and interviews visibly change next week's plan.

### M4 · Target-job mode, imports, payments, beta

- [ ] **T22 JD mode (target job)**
  - `target_jobs` table. Paste JD text (main path). For a URL: fetch once on the server, use Greenhouse, Lever or Ashby JSON when the link matches, and show "paste the text" for LinkedIn or any login wall.
  - LLM maps requirements to skill IDs with an enum-constrained schema, validated in code and stored.
  - Gap view → 2–6 week plan through the T20 engine, ending with a JD-specific interview round.
  - Also the free "Resume vs JD gap check" tool page (an SEO entry point, §9.1).

- [ ] **T23 Profile imports**
  - `profiles_external` table with a consent flag.
  - GitHub: OAuth with `read:user` (or a public username), languages, pinned repos, READMEs → project cards the interviewer uses.
  - Codeforces: official API, 1 request per 2 s, cached.
  - LeetCode: the user's own public stats through `leetcode-query`, refreshed at most daily, with a manual-entry fallback, never problem content.
  - Imports set initial mastery priors as low-weight evidence.

- [ ] **T24 Resume parser v2**
  - Zod-structured extraction: education, projects (name, stack, role, metrics, links), experience, skills, achievements. Switch to `unpdf` if it handles the §10.1 file cases better than `pdf-parse`.
  - Vision OCR fallback for scanned PDFs. Clear errors for password-protected, oversized or mislabelled files.
  - Fixture tests for the §10.1 resume cases.

- [ ] **T25 👤 Credits ledger + Polar payments**
  - `credits_ledger` and `payments` tables. Voice is billed in minutes. Grants, debits and refunds are idempotent. An automatic refund when a session fails on our side. A one-minute warning before credit runs out, then a clean stop.
  - `lib/billing/` interface (create checkout, handle webhook, grant credits) with a Polar implementation: products in INR (Prep Pass ₹299/mo, ₹799/season, voice packs ₹299/60 min and ₹599/150 min), signed webhook verification, replay safety.
  - Pricing page and an account billing page.
  - 👤 Ritik creates the Polar org and products in sandbox and provides the keys. The thread tests in sandbox only.

- [ ] **T26 Free tier + anti-abuse + cost guards**
  - Free tier limits from §9.2: daily drills and runs, one 15-minute voice screen, one JD plan.
  - Phone OTP (Clerk phone verification) before the free voice screen, one screen per verified phone.
  - Server-side per-user daily caps, an idle cutoff, and a daily spend alert (cost per session computed from `voice_turn_metrics` and token usage).
  - Rate limits on the AI and executor routes.

- [ ] **T27 DPDP basics (§8.3)**
  - `consents` table. A standalone consent notice, with separate consents for voice recording, profile imports and report sharing.
  - Raw audio off by default. Opt-in audio is deleted after 30 days by a cron job.
  - Export-my-data (JSON + files zip) and delete-my-account: every row and R2 object, tested.
  - Privacy page with the processor list, retention periods and a grievance contact. Breach runbook in `docs/BREACH-RUNBOOK.md`.
  - Flag for Ritik: a lawyer should review before payments go live (not legal advice).

- [ ] **T28 Landing, SEO pages and launch polish**
  - Update the marketing pages for the "anyone preparing for a job" audience (no Novxarc references).
  - Company process pages for TCS NQT, Infosys, Accenture, Wipro, Cognizant and Capgemini, in our own words, each with a free mock CTA.
  - Referral flow: both people get 15 free minutes, with the T26 checks.
  - Mobile pass: voice-only rounds on phones, and coding routed to desktop.
  - Load tests (k6 for HTTP at 50 req/s, the executor at 100 submissions/min) with results in `docs/NOTES.md`.

- [ ] **T29 👤 Paid beta launch checklist**
  - Fresh-clone check: the README lets someone set up the app from scratch.
  - Production env complete. Polar switched to live after Ritik's go-ahead.
  - Run the §10 checklists that can't be automated and record pass or fail in `docs/NOTES.md`.
  - The thread hands back the exact remaining human steps: legal review, the Polar live switch, community launch posts.
  - Exit: a paid beta with 100–300 organic users.

**——— MVP cut line: everything above is the paid beta. Everything below is after launch (§5.2 M5+). ———**

### M5+ · After launch (order by sign-up and usage data)

- [ ] **T30 Behavioural/HR round** with a STAR rubric and Hinglish-friendly evaluation, on the same engine and rubric system.
- [ ] **T31 Aptitude module:** an original question bank, timed tests and evidence events.
- [ ] **T32 More tech tracks:** backend, full-stack and data analyst. Content plus rubrics only, no new architecture.
- [ ] **T33 First non-tech track**, chosen from the onboarding "preparing for" data: skill list, question bank, rubric and round plan.
- [ ] **T34 Function-signature problems** (LeetCode style) with drivers for Python, C++, Java and JavaScript.
- [ ] **T35 System design round** with an Excalidraw whiteboard (check the license) and a design rubric.
- [ ] **T36 Gemini Live A/B test** against the cascaded pipeline on latency, cost and user rating.
- [ ] **T37 Study groups and friend leaderboards** for retention (§7.7), plus a skill-learning mode for users who already have a job.
- [ ] **T38 Optional B2B plan** for institutes: cohort dashboard and certified rounds, sold under this product's own entity.
