// Names shared by the token endpoint and the voice worker. One LiveKit room
// per join of an interview (roomNameFor); the worker is dispatched explicitly by name, with the
// interview id in the dispatch metadata. The candidate's participant
// identity is their Clerk user id (set by our signed token), so the worker
// can load the interview with the usual ownership check.

import { z } from 'zod';

/** ServerOptions.agentName in agent/main.ts. */
export const AGENT_NAME = 'interviewer';

const ROOM_PREFIX = 'interview-';

/** Attributes the worker sets on its participant; the session page (T12) reads them. */
export const ATTR_PHASE = 'interview.phase';
/** `completed | idle | time_cap`, set after the goodbye plays, just before the worker leaves. */
export const ATTR_ENDED = 'interview.ended';

/**
 * RPC the candidate calls on the worker to hear the last interviewer line
 * again ("Repeat the question"). Answers a RepeatResult. Not saved to the
 * transcript.
 */
export const RPC_REPEAT = 'interview.repeat';
export type RepeatResult = 'ok' | 'busy' | 'nothing' | 'ended';

/**
 * A fresh room per join: `interview-<id>.<nonce>`. A rejoin (reload, or a
 * drop longer than LiveKit's own resume) always gets a new room, so the
 * token's dispatch always starts a fresh worker; the old worker leaves with
 * its empty room.
 */
export function roomNameFor(interviewId: string, nonce: string): string {
  return `${ROOM_PREFIX}${interviewId}.${nonce}`;
}

/** The interview id in a room name made by roomNameFor, or null. */
export function interviewIdFromRoom(name: string): string | null {
  const m = /^interview-([0-9a-f-]{36})\.[A-Za-z0-9]+$/.exec(name);
  return m ? m[1] : null;
}

export const dispatchMetadataSchema = z.object({ interviewId: z.uuid() });
export type DispatchMetadata = z.infer<typeof dispatchMetadataSchema>;

/** The interview id from a job's dispatch metadata, or null if it is missing or malformed. */
export function parseDispatchMetadata(raw: string | undefined | null): DispatchMetadata | null {
  if (!raw) return null;
  try {
    const parsed = dispatchMetadataSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
