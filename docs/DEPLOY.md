# Deploy: Vercel + Neon

Production runs on **Vercel** (Next.js app and API routes) with **Neon Postgres** (decision D1
in [TASKS.md](./TASKS.md)). Auth is Clerk. This file is the setup checklist and the reference for
environment variables and the deploy flow.

## Region

Neon has no Indian region. The closest one is **AWS Singapore (`aws-ap-southeast-1`)**, checked
against the Neon regions API on 11 Dec 2026. So the Vercel functions run in **`sin1`
(Singapore)**, next to the database, set in [`vercel.json`](../vercel.json).

The plan (§3) said `bom1` because it assumed a Mumbai database. With the database in Singapore,
`bom1` would add a Mumbai↔Singapore round trip (roughly 60 ms) to *every* query, and a single
request runs several queries in sequence. `sin1` pays the India↔Singapore distance once per
request instead. LLM calls go to US providers from either region. Revisit this if Neon adds
`ap-south-1`, or when the voice agent (T11) lands, since it runs on a Mumbai VM. To switch, change
`regions` in `vercel.json`.

Data residency: user data is stored in Singapore. Note this in the privacy notice (T27).

## What exists (created 12 Dec 2026)

| Thing | Value |
|---|---|
| Neon project | `interviewai` (`purple-lab-61873796`), Postgres 17, AWS Singapore |
| Neon branches | `main` (Production), `preview` (child of `main`, Preview deploys) |
| Vercel project | `interviewai` in `ritik-modis-projects`, linked to the GitHub repo. A push to `main` deploys Production. |
| Env vars on Vercel | Clerk keys and URLs, OpenAI, Anthropic, `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, for Production and Preview. R2 is not set yet (no keys). |
| Deployment Protection | On for Preview, with one "Protection Bypass for Automation" secret. |

A preview deploy from the laptop: `vercel deploy --yes --environment preview`, then move the
`interviewai-preview-rm.vercel.app` alias to it (see Clerk webhook) (`.vercelignore` keeps the
upload small). It migrates the Neon `preview` branch before building.

## Neon (one-time)

1. Create the project:
   - Name: `interviewai`
   - Postgres: **17**, which matches local dev and CI.
   - Region: **AWS Asia Pacific 1 (Singapore)**.
2. The default branch `main` is **Production**. Create a child branch **`preview`** from `main`
   for Vercel Preview deploys, so a preview build never migrates or writes to production data.
3. For each branch, copy two connection strings from **Connect** (database `neondb`, the owner
   role):
   - **Pooled** (host contains `-pooler`): the app's `DATABASE_URL`. The app turns prepared
     statements off on pooled hosts (`lib/db/connection.ts`).
   - **Direct** (pooling switched off): `DATABASE_URL_UNPOOLED`, used by `pnpm db:migrate`.
4. Nothing else is needed. Migration `0000_extensions` runs `create extension vector` and
   `pg_trgm`, which Neon supports for the owner role.

## Vercel (one-time)

1. Create the project from this folder (`code/ai-interview`, the git root):
   `vercel link --yes --project interviewai` (or import the GitHub repo once it is pushed).
   Framework preset: Next.js. Root directory: the repo root.
2. `vercel.json` sets the region and the build command. `package.json` pins Node `26.x`
   (`engines`) and pnpm (`packageManager`).
3. Add the environment variables below, for **Production** and **Preview** separately.
4. Deployment Protection stays on for Preview. Create a **Protection Bypass for Automation**
   secret (Project → Settings → Deployment Protection) so Clerk and `pnpm webhook:smoke` can reach
   preview deploys.

## Environment variables

| Variable | Production | Preview | Notes |
|---|---|---|---|
| `DATABASE_URL` | Neon `main`, pooled | Neon `preview`, pooled | Required. The build fails without it. |
| `DATABASE_URL_UNPOOLED` | Neon `main`, direct | Neon `preview`, direct | Used only by `db:migrate`. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk | Clerk | The dev instance (`pk_test_…`) works on `*.vercel.app`. A Clerk production instance needs a custom domain; switch at launch. |
| `CLERK_SECRET_KEY` | Clerk | Clerk | Same instance as the publishable key. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | Production endpoint secret | Preview endpoint secret | Each Clerk endpoint has its own `whsec_…`. |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` | `/sign-in` | |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` | `/sign-up` | |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL` | `/dashboard` | `/dashboard` | |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL` | `/dashboard` | `/dashboard` | |
| `OPENAI_API_KEY` | key | key | Embeddings, resume summaries, OpenAI-routed tasks. |
| `ANTHROPIC_API_KEY` | key | key | Default text-LLM provider. The account needs credit. |
| `GROQ_API_KEY` | key | key | Free tier. Runs every text task until Anthropic or OpenAI has credit. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | key | key | Gemini free tier, spare provider (`google:<model>`). Its free tier may use prompts for training, so don't route real users there. |
| `AI_MODEL_<TASK>` | set (free models) | same | Per-task model override, see `.env.example`. Since 15 Dec all six point at Groq: `interview` gpt-oss-20b, `followup` and `hint` qwen3.8-27b, `evaluate`, `report` and `parse` gpt-oss-120b. T7 added a seventh task, `summary` (running interview notes); set `AI_MODEL_SUMMARY=groq:openai/gpt-oss-120b`. Groq's free cap is per model per day (about 100 requests in Dec 2026), so the tasks are spread over three models. Qwen gave wrong values in structured output, so it only does plain-text tasks. Unset them to go back to Claude. |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | R2 | R2 | Resume storage. Set all four: `serverEnv()` requires them, so resume upload **and** semantic problem selection (it reads `OPENAI_API_KEY` through `serverEnv()`) fail without them. The Clerk webhook and sign-in don't need them. |
| `EXECUTOR_URL`, `EXECUTOR_SECRET` | `https://<executor domain>`, the secret | same | The executor VM (`infra/executor/README.md`). When both are set the run endpoint uses it; otherwise it falls back to `PISTON_URL`. Until the VM exists leave all three unset: the run endpoint returns 503. |
| `PISTON_URL` | leave unset | leave unset | Piston-direct path for local dev only. Never point production at a Piston that isn't behind the executor. |
| `SEED_ALLOW_REMOTE` | never | never | Laptop-only switch for `db:seed`. |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN | same DSN | Optional. Empty turns Sentry off. Events carry `environment` from `VERCEL_ENV`, so Production and Preview stay apart. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | set | set | Optional, build-time. Uploads source maps; skipped unless all three are set. |
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog project key | leave unset | Optional. Empty turns PostHog off. Leave it off on Preview so test traffic doesn't pollute the funnel. |
| `NEXT_PUBLIC_POSTHOG_HOST` | `https://us.i.posthog.com` or `https://eu.i.posthog.com` | | Match the PostHog project's region. |

Never set `TEST_DATABASE_URL` on Vercel. With the CLI:
`vercel env add DATABASE_URL production` (it prompts for the value; nothing is written to the repo).

## Deploy flow

Every Vercel build runs `pnpm db:migrate && pnpm build` (`vercel.json`):

- `db:migrate` applies the committed migrations in `drizzle/` to that environment's database,
  through `DATABASE_URL_UNPOOLED`. Production migrates Neon `main`; Preview migrates `preview`.
  It refuses to run on Vercel against a local URL, and a failed migration fails the build, so the
  old deploy keeps serving.
- The old deploy keeps serving while the new one builds, so each migration must work with the
  code that is already live. Add columns and tables first and remove old ones in a later deploy.
  Don't rename columns in place.
- `pnpm build` alone (local, CI) never touches a database.

All previews share the one `preview` branch. If two previews need different schemas, reset the
branch from `main` in the Neon console. Neon's Vercel integration can create one branch per
preview automatically; that is a later option.

Rollback: Vercel "Instant Rollback" restores the previous deploy. Migrations don't roll back;
use Neon's point-in-time restore (6-hour window on the free plan) if a migration damages data.

## Clerk webhook

Clerk → **Webhooks** → **Add endpoint**, once per environment:

- URL: `https://<deploy-host>/api/webhooks/clerk`. For Preview, use the alias
  `interviewai-preview-rm.vercel.app` and append
  `?x-vercel-protection-bypass=<bypass secret>` so it passes Deployment Protection.
  Don't use `<project>-git-main-<team>.vercel.app`: `main` is the production branch, so that alias
  points at the Production deploy and its Production secret (the Preview secret gets HTTP 400).
  After each preview deploy, move the alias:
  `vercel alias set <new preview url> interviewai-preview-rm.vercel.app`.
- Events: `user.created`, `user.updated`, `user.deleted`.
- Copy the endpoint's **Signing Secret** into `CLERK_WEBHOOK_SIGNING_SECRET` for that
  environment, then redeploy so the function picks it up.

The route needs only `CLERK_WEBHOOK_SIGNING_SECRET` and `DATABASE_URL`. If the webhook is late or
down, `ensureUser()` creates the user row on the first signed-in request.

**Tailscale DNS:** with Tailscale's MagicDNS on (nameserver `100.100.100.100`), new
`*.neon.tech` hosts don't resolve on the laptop (`ENOTFOUND`), while public DNS resolves them. Run
laptop scripts against Neon with Tailscale DNS off, or with a Node preload that resolves
`*.neon.tech` through `1.1.1.1`. Vercel builds are not affected.

## Verify a deploy

1. **Webhook secret and database write**, from the laptop:
   ```bash
   CLERK_WEBHOOK_SIGNING_SECRET=whsec_... \
   VERCEL_AUTOMATION_BYPASS_SECRET=... \
   pnpm webhook:smoke https://<deploy-host>
   ```
   It sends a signed `user.created` and then a `user.deleted` for a fake `user_smoke_…` user and
   expects HTTP 200 for both. Add `--keep` to leave the row so you can see it in Neon.
2. **Real sign-up**: open the deploy, sign up with a new account, and check that the row exists:
   `select id, email, created_at from users order by created_at desc limit 5;` in the Neon SQL
   editor (on the branch that environment uses). Clerk → Webhooks → the endpoint → **Message
   attempts** should show `200` for `user.created`.
3. Dashboard loads after sign-in (`/dashboard`), which also exercises `ensureUser()`.

T3 is done when step 2 passes on a preview deploy.

## Problem bank

The coding round picks problems from the `problems` table. Our original bank lives in
`scripts/problems/original-problems.json` (17 problems: 6 easy, 8 medium, 3 hard, each with 2
visible examples and hidden tests). `pnpm problems:build` regenerates it from
`scripts/problems/build_original.py`, which computes every expected output by running the
reference solution. Load it into a Neon branch with its direct (unpooled) URL:

```bash
SEED_ALLOW_REMOTE=1 DATABASE_URL=<neon direct url> pnpm db:seed-problems
```

It upserts by `source_id`, so re-running keeps problem ids and users' history. Both `main` and
`preview` were seeded on 18 Dec 2026. When a user has seen every matching problem, the selector
reuses the ones they saw longest ago instead of showing "No problems available".
