import { describe, expect, it } from 'vitest';
import { TokenVerifier } from 'livekit-server-sdk';
import { AGENT_NAME } from './room';
import { createVoiceToken, liveKitConfig } from './token';

const config = { url: 'wss://example.livekit.cloud', apiKey: 'APIkey', apiSecret: 'x'.repeat(32) };
const interviewId = '5b0c5f53-2a7e-4b8e-9f43-0d6f1c2a9b11';

describe('liveKitConfig', () => {
  it('is null unless all three values are set', () => {
    expect(liveKitConfig({ LIVEKIT_URL: 'wss://x', LIVEKIT_API_KEY: 'k' })).toBeNull();
    expect(
      liveKitConfig({ LIVEKIT_URL: 'wss://x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: ' ' }),
    ).toBeNull();
    expect(
      liveKitConfig({ LIVEKIT_URL: 'wss://x', LIVEKIT_API_KEY: 'k', LIVEKIT_API_SECRET: 's' }),
    ).toEqual({ url: 'wss://x', apiKey: 'k', apiSecret: 's' });
  });
});

describe('createVoiceToken', () => {
  it('lets one user into their interview room and dispatches the interviewer', async () => {
    const out = await createVoiceToken({ config, userId: 'user_a', interviewId });
    expect(out.serverUrl).toBe(config.url);
    expect(out.roomName).toMatch(new RegExp(`^interview-${interviewId}\\.[0-9a-f]{8}$`));

    // Verifies the signature with our secret, like LiveKit does.
    const claims = await new TokenVerifier(config.apiKey, config.apiSecret).verify(out.token);
    expect(claims.sub).toBe('user_a');
    expect(claims.iss).toBe('APIkey');
    expect(claims.exp! - claims.nbf!).toBeLessThanOrEqual(10 * 60);
    expect(claims.video).toMatchObject({ roomJoin: true, room: out.roomName, canPublish: true });
    expect(claims.video?.roomAdmin).toBeUndefined();
    expect(claims.video?.roomCreate).toBeUndefined();
    const agents = claims.roomConfig?.agents ?? [];
    expect(agents).toHaveLength(1);
    expect(agents[0].agentName).toBe(AGENT_NAME);
    expect(JSON.parse(agents[0].metadata)).toEqual({ interviewId });
  });
});
