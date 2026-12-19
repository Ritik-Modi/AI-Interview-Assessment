import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';
import { beforeEach, describe, expect, it, vi } from 'vitest';

let model: MockLanguageModelV4;
vi.mock('@/lib/ai/models', () => ({ modelFor: () => model }));

const { streamInterviewerTurn } = await import('./interviewer');

const MESSAGES = [{ role: 'user' as const, content: 'I built a portal.' }];

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 3, text: 3, reasoning: 0 },
};

function textStream(parts: string[]) {
  return {
    stream: convertArrayToReadableStream([
      { type: 'stream-start' as const, warnings: [] },
      { type: 'text-start' as const, id: 't' },
      ...parts.map((delta) => ({ type: 'text-delta' as const, id: 't', delta })),
      { type: 'text-end' as const, id: 't' },
      { type: 'finish' as const, usage, finishReason: { unified: 'stop' as const, raw: 'stop' } },
    ]),
  };
}

async function collect(gen: AsyncGenerator<string>): Promise<string> {
  let out = '';
  for await (const chunk of gen) out += chunk;
  return out;
}

describe('streamInterviewerTurn', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('retries once when the model fails before any text', async () => {
    let calls = 0;
    model = new MockLanguageModelV4({
      doStream: async () => {
        calls++;
        if (calls === 1) throw new Error('Tool choice is none, but model called a tool');
        return textStream(['Got it. ', 'Tell me more.']);
      },
    });
    expect(await collect(streamInterviewerTurn('system', MESSAGES))).toBe('Got it. Tell me more.');
    expect(calls).toBe(2);
  });

  it('gives up after the second failure', async () => {
    model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error('down');
      },
    });
    await expect(collect(streamInterviewerTurn('system', MESSAGES))).rejects.toThrow('down');
  });
});
