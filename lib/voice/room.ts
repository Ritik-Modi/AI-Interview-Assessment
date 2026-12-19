// Names shared by the token endpoint and the voice worker. One LiveKit room
// per interview; the worker is dispatched explicitly by name, with the
// interview id in the dispatch metadata. The candidate's participant
// identity is their Clerk user id (set by our signed token), so the worker
// can load the interview with the usual ownership check.

import { z } from 'zod';

/** ServerOptions.agentName in agent/main.ts. */
export const AGENT_NAME = 'interviewer';

const ROOM_PREFIX = 'interview-';

export function roomNameFor(interviewId: string): string {
  return `${ROOM_PREFIX}${interviewId}`;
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
