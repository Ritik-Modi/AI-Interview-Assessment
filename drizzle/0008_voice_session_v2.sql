CREATE TABLE "voice_heard_gaps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"heard_ms" integer NOT NULL,
	"connection_quality" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN "warm_up" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "voice_heard_gaps" ADD CONSTRAINT "voice_heard_gaps_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_voice_heard_gaps_interview" ON "voice_heard_gaps" USING btree ("interview_id");