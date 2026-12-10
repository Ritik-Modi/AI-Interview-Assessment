import { describe, expect, it } from 'vitest';
import { AI_TASKS, parseModelSpec, resolveModelSpec } from './models';

describe('parseModelSpec', () => {
  it('splits provider and model id', () => {
    expect(parseModelSpec('anthropic:claude-haiku-5-5')).toEqual({
      provider: 'anthropic',
      modelId: 'claude-haiku-5-5',
    });
  });

  it('keeps colons inside the model id', () => {
    expect(parseModelSpec('openai:ft:gpt-x:org').modelId).toBe('ft:gpt-x:org');
  });

  it.each(['claude-haiku-5-5', ':x', 'anthropic:', 'bogus:model'])('rejects %s', (raw) => {
    expect(() => parseModelSpec(raw)).toThrow();
  });
});

describe('resolveModelSpec', () => {
  it('has a valid default for every task', () => {
    for (const task of AI_TASKS) expect(() => resolveModelSpec(task, {})).not.toThrow();
  });

  it('never defaults to a retired Claude 4 model', () => {
    for (const task of AI_TASKS) expect(resolveModelSpec(task, {}).modelId).not.toMatch(/sonnet-4|20250514/);
  });

  it('applies a per-task env override', () => {
    const env = { AI_MODEL_REPORT: 'openai:gpt-5-mini' };
    expect(resolveModelSpec('report', env)).toEqual({ provider: 'openai', modelId: 'gpt-5-mini' });
    expect(resolveModelSpec('hint', env).provider).toBe('anthropic');
  });

  it('ignores a blank override', () => {
    expect(resolveModelSpec('report', { AI_MODEL_REPORT: '  ' }).provider).toBe('anthropic');
  });
});
