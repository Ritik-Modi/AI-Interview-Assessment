import { describe, expect, it } from 'vitest';
import {
  redactText,
  scrubBreadcrumb,
  scrubEvent,
  stripQuery,
  stripUrlQueries,
  type ScrubbableEvent,
} from './scrub';

describe('redactText', () => {
  it('redacts emails, phone numbers and tokens', () => {
    const out = redactText(
      'user ritik@example.com phone +91 98765 43210 key sk_live_abcdefghijkl auth Bearer abc.def.ghi123',
    );
    expect(out).not.toContain('ritik@example.com');
    expect(out).not.toContain('98765');
    expect(out).not.toContain('sk_live_abcdefghijkl');
    expect(out).not.toContain('abc.def.ghi123');
    expect(out).toContain('[email]');
    expect(out).toContain('[phone]');
    expect(out).toContain('[token]');
  });

  it('keeps short numbers, UUIDs and ordinary text', () => {
    const text = 'interview 3f2b7c1e-8a4d-4f0e-9b6a-1c2d3e4f5a6b failed after 1500 ms on line 42';
    expect(redactText(text)).toBe(text);
  });
});

describe('stripQuery', () => {
  it('drops the query and fragment', () => {
    expect(stripQuery('https://x.dev/coding/session?interviewId=1&useResume=1#top')).toBe(
      'https://x.dev/coding/session',
    );
    expect(stripQuery('/dashboard')).toBe('/dashboard');
  });

  it('cuts queries only from URL-like properties', () => {
    expect(
      stripUrlQueries({ $current_url: 'https://x.dev/a?b=1', $referrer: '/r?q=1', title: 'a?b' }),
    ).toEqual({ $current_url: 'https://x.dev/a', $referrer: '/r', title: 'a?b' });
  });
});

describe('scrubEvent', () => {
  const event = (): ScrubbableEvent => ({
    message: 'Failed for ritik@example.com',
    request: {
      url: 'https://app.dev/api/problems/execute?debug=1',
      data: { code: 'print(secret)', resumeText: 'Ritik Modi, JECRC' },
      cookies: { __session: 'jwt' },
      query_string: 'debug=1',
      headers: {
        'User-Agent': 'Mozilla',
        Authorization: 'Bearer abcdefgh12345',
        Cookie: '__session=jwt',
        'content-type': 'application/json',
      },
    },
    user: { id: 'user_123', email: 'ritik@example.com', ip_address: '1.2.3.4' },
    exception: { values: [{ value: 'duplicate key for ritik@example.com' }] },
    breadcrumbs: [
      { category: 'console', message: 'resume text here' },
      {
        category: 'fetch',
        data: { method: 'POST', url: '/api/x?token=abc', status_code: 500, body: 'secret' },
      },
    ],
    extra: { transcript: 'hello' },
    transaction: '/coding/session?interviewId=abc',
  });

  it('removes bodies, cookies, queries and private headers', () => {
    const out = scrubEvent(event());
    expect(out.request).toEqual({
      url: 'https://app.dev/api/problems/execute',
      headers: { 'User-Agent': 'Mozilla', 'content-type': 'application/json' },
    });
  });

  it('keeps only the user id', () => {
    expect(scrubEvent(event()).user).toEqual({ id: 'user_123' });
  });

  it('redacts messages and exception values', () => {
    const out = scrubEvent(event());
    expect(out.message).toBe('Failed for [email]');
    expect(out.exception?.values?.[0]?.value).toBe('duplicate key for [email]');
  });

  it('drops console breadcrumbs, extra and breadcrumb bodies', () => {
    const out = scrubEvent(event());
    expect(out.breadcrumbs).toEqual([
      { category: 'fetch', data: { method: 'POST', url: '/api/x', status_code: 500 } },
    ]);
    expect(out.extra).toBeUndefined();
    expect(out.transaction).toBe('/coding/session');
  });

  it('never leaves resume text, code or a session cookie in the JSON', () => {
    const json = JSON.stringify(scrubEvent(event()));
    for (const secret of [
      'print(secret)',
      'Ritik Modi',
      '__session',
      'jwt',
      'resume text',
      'hello',
    ]) {
      expect(json).not.toContain(secret);
    }
  });
});

describe('scrubBreadcrumb', () => {
  it('strips the query from a navigation message', () => {
    expect(scrubBreadcrumb({ category: 'navigation', message: '/coding/session?x=1' })).toEqual({
      category: 'navigation',
      message: '/coding/session',
    });
  });
});
