import { describe, expect, it } from 'vitest';
import { buildSystemPrompt } from './voice-interview';

describe('buildSystemPrompt', () => {
  for (const type of ['technical_screen', 'coding'] as const) {
    it(`${type}: is honest about being an AI`, () => {
      const p = buildSystemPrompt({ type, role: 'swe' });
      expect(p).not.toMatch(/do not say you are an ai/i);
      expect(p).toMatch(/never claim to be human/i);
    });

    it(`${type}: includes the resume summary when given`, () => {
      const p = buildSystemPrompt({ type, role: 'swe', resumeSummary: 'Built a Next.js placement portal.' });
      expect(p).toContain('<resume>\nBuilt a Next.js placement portal.\n</resume>');
    });

    it(`${type}: omits the resume block when there is none`, () => {
      expect(buildSystemPrompt({ type, role: 'swe', resumeSummary: null })).not.toContain('<resume>');
    });
  }
});
