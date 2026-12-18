ALTER TABLE "resumes" ADD COLUMN "projects" jsonb;--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN "context_pack" jsonb;--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN "round_state" jsonb;--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN "round_summary" jsonb;