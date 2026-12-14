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
