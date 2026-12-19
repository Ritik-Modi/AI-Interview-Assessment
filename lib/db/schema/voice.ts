// Voice interviews (T11). One `voice_turn_metrics` row per candidate turn
// answered by the LiveKit worker: when the candidate stopped speaking (VAD)
// and how long each stage took after that. Offsets are milliseconds from
// `vad_end_at`, so voice-to-voice latency is `tts_first_byte_ms` and the
// stage costs are differences between neighbouring columns. Owned through
// interview_id like the other child tables.

import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { interviews } from './interviews';

export const voiceTurnMetrics = pgTable(
  'voice_turn_metrics',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    /** transcripts.turn_index of the candidate's turn. */
    user_turn_index: integer('user_turn_index').notNull(),
    /** transcripts.turn_index of the interviewer's reply, null if it never started. */
    ai_turn_index: integer('ai_turn_index'),
    /** Last VAD end of speech before the turn was committed. Null if VAD saw no speech. */
    vad_end_at: timestamp('vad_end_at', { withTimezone: true }),
    /** VAD end → final transcript from STT. */
    stt_final_ms: integer('stt_final_ms'),
    /** VAD end → the turn detector committed the turn. */
    end_of_turn_ms: integer('end_of_turn_ms'),
    /** VAD end → first token from the interviewer model. */
    llm_first_token_ms: integer('llm_first_token_ms'),
    /** VAD end → first byte of reply audio from TTS (voice-to-voice, before playout). */
    tts_first_byte_ms: integer('tts_first_byte_ms'),
    /** A cached filler ("Okay.") played because the reply was slow. */
    filler_played: boolean('filler_played').notNull().default(false),
    /** The candidate barged in before the reply finished. */
    interrupted: boolean('interrupted').notNull().default(false),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // The unique key also serves reads by interview, in turn order.
  (t) => [unique('voice_turn_metrics_interview_turn_key').on(t.interview_id, t.user_turn_index)],
);

export type VoiceTurnMetric = typeof voiceTurnMetrics.$inferSelect;
export type NewVoiceTurnMetric = typeof voiceTurnMetrics.$inferInsert;

// Voice-to-voice latency as heard in the candidate's browser (T12, M1 exit
// check): end of their speech → first interviewer audio, from level meters
// on the mic and the interviewer's track (lib/voice/heard-gap.ts). One row
// per reply; not tied to a turn index, because the browser doesn't know it.
export const voiceHeardGaps = pgTable(
  'voice_heard_gaps',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    interview_id: uuid('interview_id')
      .notNull()
      .references(() => interviews.id, { onDelete: 'cascade' }),
    heard_ms: integer('heard_ms').notNull(),
    /** LiveKit's connection quality for the candidate at the time: excellent | good | poor | lost. */
    connection_quality: text('connection_quality'),
    created_at: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('idx_voice_heard_gaps_interview').on(t.interview_id)],
);

export type VoiceHeardGap = typeof voiceHeardGaps.$inferSelect;
