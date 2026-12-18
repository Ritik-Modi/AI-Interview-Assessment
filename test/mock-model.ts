// A mock report model for unit tests: returns a fixed object (or one built
// from the prompt) as JSON text, and records every call.

import { MockLanguageModelV4 } from 'ai/test';

type Call = MockLanguageModelV4['doGenerateCalls'][number];

export function mockJsonModel(reply: unknown | ((promptText: string) => unknown)) {
  return new MockLanguageModelV4({
    provider: 'mock',
    modelId: 'report-model',
    doGenerate: async (opts) => {
      const body = typeof reply === 'function' ? reply(promptText(opts)) : reply;
      return {
        content: [{ type: 'text', text: JSON.stringify(body) }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 10, text: 10, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

/** Every text part of the prompt (system and messages), joined. */
export function promptText(call: Call): string {
  const parts: string[] = [];
  for (const m of call.prompt) {
    if (typeof m.content === 'string') parts.push(m.content);
    else for (const p of m.content) if (p.type === 'text') parts.push(p.text);
  }
  return parts.join('\n');
}
