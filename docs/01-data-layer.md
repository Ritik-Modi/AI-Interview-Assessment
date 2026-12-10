# Data layer: Drizzle + Postgres

The app stores everything in Postgres through **Drizzle ORM** on the **postgres-js** driver
(decision D1 in [TASKS.md](./TASKS.md)). Local Postgres 17 is used for dev and tests; Neon
is the production host (set up in T3). Supabase is gone: there is no supabase-js, no
`supabase/schema.sql` and no RLS.

## Layout

| Path | What it is |
|---|---|
| `lib/db/schema/*` | The schema: `enums.ts`, `users.ts` (users, resumes), `problems.ts` (problems, user_problem_history), `interviews.ts` (interviews, transcripts, code_submissions, feedback). Row types: `User`, `Resume`, `Problem`, `Interview`, `Transcript`, `CodeSubmission`, `Feedback` (and `New*` for inserts). |
| `drizzle/` | Committed migrations. `0000_extensions` (vector, pg_trgm) and `0002_users_updated_at_trigger` are hand-written; `0001_initial_schema` is generated. |
| `lib/db/connection.ts` | `createDb(url)` factory. Not server-only, so scripts and tests can use it. |
| `lib/db/client.ts` | `getDb()`: the app's pool from `DATABASE_URL`. `server-only`. |
| `lib/db/migrate.ts` | `runMigrations(url)`, used by `pnpm db:migrate` and the test setup. |
| `lib/db/repo/*` | Repository functions. Routes and services call these, never Drizzle directly. |
| `scripts/db-migrate.ts`, `scripts/db-seed.ts` | `pnpm db:migrate`, `pnpm db:seed`. |
| `scripts/lib/db.ts` | Script helpers: loads `.env.local`, opens a connection, `replaceProblemsForSource()`. |

Column keys are snake_case in TypeScript too (`user_id`, `created_at`), because rows are
returned as-is in API responses and the UI reads those names. Timestamps are `Date` objects
in code and ISO strings in JSON.

## Access control

Clerk issues the identities (TEXT ids such as `user_2abc...`), so the database has no
notion of the current user and there is no RLS. **Every user-owned read or write takes a
`userId` and filters by it** in `lib/db/repo/*`:

- `interviews` and `resumes` have a `user_id` column and every query filters on it.
- `transcripts`, `code_submissions` and `feedback` are owned through `interview_id`. Reads
  join `interviews` and filter on `interviews.user_id`; writes check that the interview
  belongs to the user first and return `null` (writing nothing) if it doesn't.
- An id that isn't a UUID, an unknown id and another user's id all give the same result:
  `null` or `[]`. Routes turn that into `404`, so they don't reveal that the row exists.

`lib/db/repo/ownership.int.test.ts` checks "user A cannot read or write user B's data" for
every user-owned table. Add a case there for each new user-owned table.

## Repository functions

| File | Functions |
|---|---|
| `repo/users.ts` | `getUser(id)`, `upsertUser(input)`, `updateUser(id, patch)`, `deleteUser(id)` |
| `repo/resumes.ts` | `createResume(input)`, `getResume(userId, id)`, `listResumes(userId)`, `getLatestResume(userId)`, `updateResume(userId, id, patch)`, `deleteResume(userId, id)` |
| `repo/interviews.ts` | `createInterview(input)`, `getInterview(userId, id)`, `listInterviews(userId)`, `updateInterview(userId, id, patch)`, `insertTranscriptTurn(userId, input)`, `getTranscript(userId, interviewId)`, `insertCodeSubmission(userId, input)`, `listCodeSubmissions(userId, interviewId)`, `getFeedback(userId, interviewId)`, `insertFeedback(userId, input)`, `getRecentWeakTags(userId)` |
| `repo/problems.ts` | `getProblem(id)`, `getProblemTestCases(id)`, `listProblems(filter)`, `countProblems(source?)`, `latestProblemCreatedAt(source)`, `matchProblems(options)`, `getSeenProblemIds(userId)`, `recordProblemsShown(userId, ids)`, `recordProblemAttempt(userId, problemId, score)` |
| `repo/ids.ts` | `isUuid(value)` |

`matchProblems` replaces the old `match_problems()` SQL function: cosine distance on
`problems.embedding` (512 dims, HNSW index), with optional role, difficulty and any-of-tags
filters and an exclude list.

## Schema notes

- `problems` carries attribution on every row: `source` (`codeforces`, `leetcode`, `github`,
  `custom`), `source_url`, `source_id`, `license` (SPDX id) and `original` (true for our own
  problems). `test_cases` is `[{ input, expected_output }]` (stdin/stdout, D6).
- The embedding index is HNSW (`vector_cosine_ops`), which needs no rebuild as rows are added.
- `users.updated_at` is kept current by the `trg_users_updated` trigger.
- Cascades: deleting a user deletes their resumes, interviews and problem history; deleting
  an interview deletes its transcripts, code submissions and feedback; deleting a problem or
  resume sets `problem_id` / `resume_id` to null on interviews and submissions.

## Environment

| Variable | Used by |
|---|---|
| `DATABASE_URL` | The app (`getDb()`), `db:migrate`, `db:seed` and the seed scripts. TLS is required for any non-local host unless the URL sets `sslmode`. A Neon pooled host (`-pooler`) turns prepared statements off. |
| `TEST_DATABASE_URL` | Integration tests. The database name must end in `_test`. |
| `SEED_ALLOW_REMOTE=1` | Lets `db:seed` write to a non-local database. |

`app/src/lib/env.ts` validates them: `databaseUrl()` checks only `DATABASE_URL`, so the data
layer works in dev even when unrelated secrets are empty. `serverEnv()` also requires it.

## Local setup

```bash
brew install postgresql@17 && brew services start postgresql@17
# pgvector: the Homebrew bottle only ships for Postgres 18/19, so build it for 17:
curl -fsSL https://github.com/pgvector/pgvector/archive/refs/tags/v0.8.7.tar.gz | tar xz
make -C pgvector-0.8.7 PG_CONFIG=/opt/homebrew/opt/postgresql@17/bin/pg_config
make -C pgvector-0.8.7 install PG_CONFIG=/opt/homebrew/opt/postgresql@17/bin/pg_config
createdb interview_dev && createdb interview_test

# .env.local
DATABASE_URL=postgres://<mac-user>@localhost:5432/interview_dev
TEST_DATABASE_URL=postgres://<mac-user>@localhost:5432/interview_test

pnpm db:migrate   # applies drizzle/ (also creates the vector and pg_trgm extensions)
pnpm db:seed      # dev user user_dev_local + 3 original problems with test cases
```

## Changing the schema

1. Edit `lib/db/schema/*`.
2. `pnpm db:generate` writes the next migration into `drizzle/`. Read the SQL. For SQL that
   Drizzle can't express (extensions, triggers), use `pnpm exec drizzle-kit generate --custom --name=<name>`
   and write it by hand.
3. `pnpm db:migrate`, then `pnpm test`. Commit the migration with the schema change.

Never edit a migration that has been applied anywhere shared; add a new one.

## Tests

`pnpm test` runs two Vitest projects:

- `unit`: every `*.test.ts` except `*.int.test.ts`. No database, no network.
- `integration`: `*.int.test.ts`, only when `TEST_DATABASE_URL` is set (from the
  environment, or read from `.env.local`; set it empty to skip). It refuses any database
  whose name doesn't end in `_test`, migrates once per run, truncates every table before each
  test, and runs files one at a time. Helpers are in `test/integration/`.

CI runs the integration tests against a `pgvector/pgvector:pg17` service container.

## Clerk → users sync

The Clerk webhook (`app/api/webhooks/clerk/route.ts`, svix-verified) handles
`user.created`, `user.updated` and `user.deleted` through `upsertUser` / `deleteUser`.
`ensureUser()` in `app/src/lib/auth.ts` is the fallback for a request that lands before the
webhook. Both are idempotent. The webhook needs `CLERK_WEBHOOK_SIGNING_SECRET`; setting it
up end to end is part of T3.
