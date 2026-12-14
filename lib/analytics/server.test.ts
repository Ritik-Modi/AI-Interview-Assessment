import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const captureImmediate = vi.fn(async () => {});
const constructed = vi.fn();

vi.mock('posthog-node', () => ({
  PostHog: class {
    constructor(...args: unknown[]) {
      constructed(...args);
    }
    captureImmediate = captureImmediate;
  },
}));
// Run after() callbacks right away.
vi.mock('next/server', () => ({ after: (fn: () => unknown) => void fn() }));

async function load() {
  vi.resetModules();
  return import('./server');
}

describe('captureServerEvent', () => {
  beforeEach(() => {
    captureImmediate.mockClear();
    constructed.mockClear();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does nothing without a PostHog key', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', '');
    const { captureServerEvent } = await load();
    captureServerEvent('user_1', 'interview_started', { interview_type: 'coding' });
    expect(constructed).not.toHaveBeenCalled();
    expect(captureImmediate).not.toHaveBeenCalled();
  });

  it('sends a valid event under the Clerk user id', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    const { captureServerEvent } = await load();
    captureServerEvent('user_1', 'interview_started', { interview_type: 'coding' });
    expect(captureImmediate).toHaveBeenCalledWith({
      distinctId: 'user_1',
      event: 'interview_started',
      properties: { interview_type: 'coding' },
    });
  });

  it('drops an event with properties outside its schema', async () => {
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_test');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { captureServerEvent } = await load();
    captureServerEvent('user_1', 'interview_started', {
      interview_type: 'coding',
      resume: 'Ritik Modi, JECRC',
    } as never);
    expect(captureImmediate).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
