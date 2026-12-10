CREATE TYPE "public"."interview_status" AS ENUM('in_progress', 'completed', 'abandoned');--> statement-breakpoint
CREATE TYPE "public"."interview_type" AS ENUM('technical_screen', 'coding');--> statement-breakpoint
CREATE TYPE "public"."problem_difficulty" AS ENUM('easy', 'medium', 'hard');--> statement-breakpoint
CREATE TYPE "public"."speaker_role" AS ENUM('ai', 'user', 'system');--> statement-breakpoint
CREATE TABLE "resumes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"r2_key" text NOT NULL,
	"file_name" text,
	"parsed_text" text,
	"summary" text,
	"skills" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text,
	"target_role" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"difficulty" "problem_difficulty" NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"test_cases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text,
	"source_url" text,
	"source_id" text,
	"license" text,
	"original" boolean DEFAULT false NOT NULL,
	"solution_code" text,
	"language" text,
	"embedding" vector(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_problem_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"problem_id" uuid NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"score" integer,
	CONSTRAINT "user_problem_history_user_id_problem_id_key" UNIQUE("user_id","problem_id"),
	CONSTRAINT "user_problem_history_score_check" CHECK ("user_problem_history"."score" is null or "user_problem_history"."score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "code_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"problem_id" uuid,
	"language" text NOT NULL,
	"code" text NOT NULL,
	"stdout" text,
	"stderr" text,
	"passed" boolean,
	"tests_passed" integer,
	"tests_total" integer,
	"eval_summary" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"score" integer,
	"summary" text,
	"strengths" text[],
	"weaknesses" text[],
	"weak_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"suggestions" text[],
	"model" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_interview_id_unique" UNIQUE("interview_id"),
	CONSTRAINT "feedback_score_check" CHECK ("feedback"."score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "interviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"type" "interview_type" NOT NULL,
	"role" text NOT NULL,
	"problem_id" uuid,
	"resume_id" uuid,
	"status" "interview_status" DEFAULT 'in_progress' NOT NULL,
	"score" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interviews_score_check" CHECK ("interviews"."score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "transcripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"turn_index" integer NOT NULL,
	"speaker" "speaker_role" NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcripts_interview_id_turn_index_key" UNIQUE("interview_id","turn_index")
);
--> statement-breakpoint
ALTER TABLE "resumes" ADD CONSTRAINT "resumes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_problem_history" ADD CONSTRAINT "user_problem_history_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_problem_history" ADD CONSTRAINT "user_problem_history_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_submissions" ADD CONSTRAINT "code_submissions_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_submissions" ADD CONSTRAINT "code_submissions_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_resume_id_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."resumes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcripts" ADD CONSTRAINT "transcripts_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_resumes_user" ON "resumes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_problems_tags" ON "problems" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "idx_problems_roles" ON "problems" USING gin ("roles");--> statement-breakpoint
CREATE INDEX "idx_problems_difficulty" ON "problems" USING btree ("difficulty");--> statement-breakpoint
CREATE INDEX "idx_problems_embedding" ON "problems" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "idx_uph_user" ON "user_problem_history" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_uph_problem" ON "user_problem_history" USING btree ("problem_id");--> statement-breakpoint
CREATE INDEX "idx_submissions_interview" ON "code_submissions" USING btree ("interview_id");--> statement-breakpoint
CREATE INDEX "idx_feedback_interview" ON "feedback" USING btree ("interview_id");--> statement-breakpoint
CREATE INDEX "idx_interviews_user" ON "interviews" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_interviews_problem" ON "interviews" USING btree ("problem_id");--> statement-breakpoint
CREATE INDEX "idx_transcripts_interview" ON "transcripts" USING btree ("interview_id","turn_index");