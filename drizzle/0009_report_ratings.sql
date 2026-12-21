CREATE TABLE "report_ratings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_ratings_interview_id_unique" UNIQUE("interview_id"),
	CONSTRAINT "report_ratings_rating_check" CHECK ("report_ratings"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "report_ratings" ADD CONSTRAINT "report_ratings_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;