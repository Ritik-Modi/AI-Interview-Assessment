CREATE TABLE "report_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"rubric_score_id" uuid NOT NULL,
	"claim_index" integer NOT NULL,
	"claim_text" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_flags_score_claim_key" UNIQUE("rubric_score_id","claim_index")
);
--> statement-breakpoint
CREATE TABLE "rubric_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"rubric_id" text NOT NULL,
	"item_key" text NOT NULL,
	"score" integer,
	"scored_by" text NOT NULL,
	"claims" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rubric_scores_interview_item_key" UNIQUE("interview_id","item_key"),
	CONSTRAINT "rubric_scores_score_check" CHECK ("rubric_scores"."score" between 1 and 4)
);
--> statement-breakpoint
CREATE TABLE "rubrics" (
	"id" text PRIMARY KEY NOT NULL,
	"interview_type" "interview_type" NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"items" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "code_submissions" ADD COLUMN "kind" text DEFAULT 'run' NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "rubric_id" text;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "insufficient_evidence" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "injection_suspected" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "claims_total" integer;--> statement-breakpoint
ALTER TABLE "feedback" ADD COLUMN "claims_dropped" integer;--> statement-breakpoint
ALTER TABLE "report_flags" ADD CONSTRAINT "report_flags_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_flags" ADD CONSTRAINT "report_flags_rubric_score_id_rubric_scores_id_fk" FOREIGN KEY ("rubric_score_id") REFERENCES "public"."rubric_scores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rubric_scores" ADD CONSTRAINT "rubric_scores_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rubric_scores" ADD CONSTRAINT "rubric_scores_rubric_id_rubrics_id_fk" FOREIGN KEY ("rubric_id") REFERENCES "public"."rubrics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_report_flags_interview" ON "report_flags" USING btree ("interview_id");--> statement-breakpoint
CREATE INDEX "idx_rubric_scores_interview" ON "rubric_scores" USING btree ("interview_id");--> statement-breakpoint
-- Before this column, Submit (/api/problems/evaluate) was the only writer that
-- left stdout empty while recording test counts; Run always stored stdout.
UPDATE "code_submissions" SET "kind" = 'submit' WHERE "stdout" IS NULL AND "tests_total" IS NOT NULL;
