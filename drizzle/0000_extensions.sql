-- Extensions the schema needs. Both are available on Neon and on local
-- Postgres 17 once pgvector is installed. gen_random_uuid() is built in (PG 13+).
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;
