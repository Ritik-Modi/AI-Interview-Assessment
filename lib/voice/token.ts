// LiveKit join tokens for voice interviews (SERVER ONLY). A token lets one
// user join their interview's room and dispatches the interviewer worker
// into it. Without LiveKit keys voice is off and the route answers 503.

import 'server-only';
import { randomBytes } from 'node:crypto';
import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';
import { AGENT_NAME, roomNameFor, type DispatchMetadata } from './room';

export type LiveKitConfig = { url: string; apiKey: string; apiSecret: string };

/** LiveKit settings from the environment, or null when any is missing. */
export function liveKitConfig(
  env: Record<string, string | undefined> = process.env,
): LiveKitConfig | null {
  const url = env.LIVEKIT_URL?.trim();
  const apiKey = env.LIVEKIT_API_KEY?.trim();
  const apiSecret = env.LIVEKIT_API_SECRET?.trim();
  return url && apiKey && apiSecret ? { url, apiKey, apiSecret } : null;
}

/** Long enough to join; the connection outlives the token once joined. */
export const TOKEN_TTL_SEC = 10 * 60;

export async function createVoiceToken(opts: {
  config: LiveKitConfig;
  userId: string;
  interviewId: string;
}): Promise<{ serverUrl: string; roomName: string; token: string }> {
  const roomName = roomNameFor(opts.interviewId, randomBytes(4).toString('hex'));
  const token = new AccessToken(opts.config.apiKey, opts.config.apiSecret, {
    identity: opts.userId,
    ttl: TOKEN_TTL_SEC,
  });
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  const metadata: DispatchMetadata = { interviewId: opts.interviewId };
  token.roomConfig = new RoomConfiguration({
    agents: [new RoomAgentDispatch({ agentName: AGENT_NAME, metadata: JSON.stringify(metadata) })],
  });
  return { serverUrl: opts.config.url, roomName, token: await token.toJwt() };
}
