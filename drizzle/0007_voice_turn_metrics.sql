CREATE TABLE "voice_turn_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"interview_id" uuid NOT NULL,
	"user_turn_index" integer NOT NULL,
	"ai_turn_index" integer,
	"vad_end_at" timestamp with time zone,
	"stt_final_ms" integer,
	"end_of_turn_ms" integer,
	"llm_first_token_ms" integer,
	"tts_first_byte_ms" integer,
	"filler_played" boolean DEFAULT false NOT NULL,
	"interrupted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voice_turn_metrics_interview_turn_key" UNIQUE("interview_id","user_turn_index")
);
--> statement-breakpoint
ALTER TABLE "interviews" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "voice_turn_metrics" ADD CONSTRAINT "voice_turn_metrics_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;