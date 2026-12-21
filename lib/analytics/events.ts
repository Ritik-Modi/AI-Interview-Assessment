// =====================================================================
// events.ts — the product analytics events and their allowed properties.
//
// Every event sent to PostHog (server or browser) goes through
// `validateEvent`. Each schema is strict and holds only enums, numbers
// and booleans, so resume text, transcripts, code, emails and names can't
// reach analytics even by mistake. An event that fails validation is
// dropped, not sent with fewer fields.
//
// Funnel (plan §5 M0): user_signed_up → interview_started → code_run.
// Tester funnel: interview_started → interview_completed → report_viewed
// → report_rated. "Abandoned" is a started session with no completed event.
// =====================================================================

import { z } from 'zod';

const interviewType = z.enum(['technical_screen', 'coding']);
const language = z.enum([
  'python',
  'javascript',
  'typescript',
  'java',
  'cpp',
  'c',
  'go',
  'rust',
  'ruby',
  'other',
]);

export const EVENT_SCHEMAS = {
  // A users row was created: from the Clerk webhook or the first request.
  user_signed_up: z.strictObject({ via: z.enum(['webhook', 'first_request']) }),
  // An interview row was created (a session started).
  interview_started: z.strictObject({ interview_type: interviewType }),
  // The user pressed Run in the coding round.
  code_run: z.strictObject({
    language,
    mode: z.enum(['tests', 'stdin']),
    tests_total: z.number().int().min(0).optional(),
    tests_passed: z.number().int().min(0).optional(),
    all_passed: z.boolean().optional(),
    in_interview: z.boolean(),
  }),
  // The session ended. Sent once, on the in_progress → completed change.
  // end_reason: the round engine closed it (completed / idle / time_cap) or
  // the candidate pressed End (user_ended).
  interview_completed: z.strictObject({
    interview_type: interviewType,
    end_reason: z.enum(['completed', 'idle', 'time_cap', 'user_ended']),
    duration_sec: z.number().int().min(0),
  }),
  // The report page loaded a report (every view, generated or not).
  report_viewed: z.strictObject({
    interview_type: interviewType,
    has_rubric: z.boolean(),
    first_view: z.boolean(),
  }),
  // The candidate rated the session on the report page. The comment itself
  // stays in the DB (report_ratings); only whether there was one is sent.
  report_rated: z.strictObject({
    interview_type: interviewType,
    rating: z.number().int().min(1).max(5),
    has_comment: z.boolean(),
  }),
} as const;

export type EventName = keyof typeof EVENT_SCHEMAS;
export type EventProps<N extends EventName> = z.infer<(typeof EVENT_SCHEMAS)[N]>;

/** Map any language string to the closed set above. */
export function analyticsLanguage(value: string): z.infer<typeof language> {
  const parsed = language.safeParse(value);
  return parsed.success ? parsed.data : 'other';
}

/** The props if they match the event's schema, else null (drop the event). */
export function validateEvent<N extends EventName>(name: N, props: unknown): EventProps<N> | null {
  const schema = EVENT_SCHEMAS[name];
  if (!schema) return null;
  const parsed = schema.safeParse(props);
  return parsed.success ? (parsed.data as EventProps<N>) : null;
}
