CREATE TYPE "public"."resume_status" AS ENUM('processing', 'ready', 'failed');--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "status" "resume_status" DEFAULT 'processing' NOT NULL;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "resumes" ADD COLUMN "status_updated_at" timestamp with time zone DEFAULT now() NOT NULL;
--> statement-breakpoint
-- Rows from before background analysis were parsed in the request, so they are
-- done: 'ready' if they got a summary, otherwise 'failed' (user can retry).
UPDATE "resumes" SET "status" = CASE WHEN "summary" IS NOT NULL AND "summary" <> '' THEN 'ready'::resume_status ELSE 'failed'::resume_status END, "error" = CASE WHEN "summary" IS NOT NULL AND "summary" <> '' THEN NULL ELSE 'Analysis did not finish. Retry to analyse this resume.' END;
