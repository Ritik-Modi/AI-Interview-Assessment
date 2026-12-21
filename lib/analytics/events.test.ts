import { describe, expect, it } from 'vitest';
import { analyticsLanguage, validateEvent } from './events';

describe('validateEvent', () => {
  it('accepts the funnel events with allowed properties', () => {
    expect(validateEvent('user_signed_up', { via: 'webhook' })).toEqual({ via: 'webhook' });
    expect(validateEvent('interview_started', { interview_type: 'coding' })).toEqual({
      interview_type: 'coding',
    });
    expect(
      validateEvent('code_run', {
        language: 'python',
        mode: 'tests',
        tests_total: 3,
        tests_passed: 2,
        all_passed: false,
        in_interview: true,
      }),
    ).not.toBeNull();
  });

  it('drops an event carrying any extra field (no free text gets through)', () => {
    expect(validateEvent('user_signed_up', { via: 'webhook', email: 'a@b.co' })).toBeNull();
    expect(
      validateEvent('code_run', {
        language: 'python',
        mode: 'stdin',
        in_interview: false,
        code: 'x',
      }),
    ).toBeNull();
    expect(
      validateEvent('interview_started', { interview_type: 'coding', resume: 'Ritik Modi' }),
    ).toBeNull();
  });

  it('drops values outside the enums', () => {
    expect(validateEvent('interview_started', { interview_type: 'my resume text' })).toBeNull();
    expect(
      validateEvent('code_run', { language: 'brainf', mode: 'tests', in_interview: true }),
    ).toBeNull();
  });

  it('accepts the tester funnel events and rejects free text in them', () => {
    expect(
      validateEvent('interview_completed', {
        interview_type: 'technical_screen',
        end_reason: 'user_ended',
        duration_sec: 912,
      }),
    ).not.toBeNull();
    expect(
      validateEvent('report_viewed', {
        interview_type: 'coding',
        has_rubric: true,
        first_view: true,
      }),
    ).not.toBeNull();
    expect(
      validateEvent('report_rated', { interview_type: 'coding', rating: 4, has_comment: true }),
    ).not.toBeNull();
    expect(
      validateEvent('report_rated', {
        interview_type: 'coding',
        rating: 4,
        has_comment: true,
        comment: 'the voice lagged',
      }),
    ).toBeNull();
    expect(
      validateEvent('report_rated', { interview_type: 'coding', rating: 6, has_comment: false }),
    ).toBeNull();
  });

  it('drops unknown event names', () => {
    expect(validateEvent('resume_uploaded' as never, {})).toBeNull();
  });
});

describe('analyticsLanguage', () => {
  it('maps unknown languages to "other"', () => {
    expect(analyticsLanguage('cpp')).toBe('cpp');
    expect(analyticsLanguage('<script>')).toBe('other');
  });
});
