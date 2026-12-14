// =====================================================================
// scrub.ts — strip personal data from Sentry events before they leave
// the process. Used by the server, edge and browser Sentry configs.
//
// What goes:
//   • request bodies, cookies, query strings and every header except a
//     short allowlist (resume text, code and transcripts travel in bodies);
//   • user fields other than the Clerk id (no email, name or IP);
//   • console breadcrumbs (they can print anything) and breadcrumb data
//     other than method, status and a path without its query;
//   • emails, phone numbers and secret-looking tokens in messages and
//     exception values.
// Plain module, no Sentry import, so it is unit-tested directly.
// =====================================================================

const KEPT_HEADERS = new Set(['user-agent', 'content-type', 'content-length', 'accept']);
const KEPT_BREADCRUMB_DATA = new Set(['method', 'status_code', 'url', 'from', 'to']);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// +91 98765 43210, 98765-43210, (555) 555-0100, 9876543210 …
const PHONE = /(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,5}\)[\s-]?)?\d{3,5}[\s-]?\d{3,5}[\s-]?\d{0,4}\b/g;
// sk_live_…, pk_test_…, whsec_…, Bearer …, long hex/base64 runs. The long
// run excludes "-" so UUIDs (row ids, useful for debugging) survive.
const TOKEN =
  /\b(?:sk|pk|rk|whsec|phc|phx)_[A-Za-z0-9_]{8,}|\bBearer\s+[A-Za-z0-9._~+/=-]{8,}|\b[A-Za-z0-9+/_]{32,}={0,2}/g;

/** Redact emails, phone numbers and secret-looking tokens in free text. */
export function redactText(text: string): string {
  return text
    .replace(TOKEN, '[token]')
    .replace(EMAIL, '[email]')
    .replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 9 ? '[phone]' : m));
}

/** Drop the query string and fragment of a URL or path. */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

/** Drop the query string from URL-like properties ($current_url, $referrer, …). */
export function stripUrlQueries(properties: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    out[key] = typeof value === 'string' && /url|referrer/i.test(key) ? stripQuery(value) : value;
  }
  return out;
}

// Minimal structural types: the parts of a Sentry event we touch. Kept
// local so this file does not depend on @sentry/* types.
type ScrubbableRequest = {
  url?: string;
  data?: unknown;
  cookies?: unknown;
  query_string?: unknown;
  headers?: Record<string, string>;
  env?: unknown;
};
type ScrubbableBreadcrumb = {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
};
type ScrubbableException = { value?: string };
export type ScrubbableEvent = {
  message?: string;
  request?: ScrubbableRequest;
  user?: { id?: string | number; [key: string]: unknown };
  breadcrumbs?: ScrubbableBreadcrumb[];
  exception?: { values?: ScrubbableException[] };
  extra?: Record<string, unknown>;
  transaction?: string;
};

function scrubRequest(request: ScrubbableRequest): ScrubbableRequest {
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(request.headers ?? {})) {
    if (KEPT_HEADERS.has(key.toLowerCase())) headers[key] = value;
  }
  return {
    ...(request.url ? { url: stripQuery(request.url) } : {}),
    headers,
  };
}

/** Returns null to drop the breadcrumb. */
export function scrubBreadcrumb<T extends ScrubbableBreadcrumb>(crumb: T): T | null {
  if (crumb.category === 'console') return null;
  const out: T = { ...crumb };
  if (out.message) out.message = redactText(stripQueryIfUrl(out.message));
  if (out.data) {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(out.data)) {
      if (!KEPT_BREADCRUMB_DATA.has(key)) continue;
      data[key] = typeof value === 'string' ? stripQuery(value) : value;
    }
    out.data = data;
  }
  return out;
}

function stripQueryIfUrl(text: string): string {
  return /^(https?:\/\/|\/)\S*$/.test(text) ? stripQuery(text) : text;
}

/** Scrub an error or transaction event in place and return it. */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  if (event.request) event.request = scrubRequest(event.request);
  if (event.user) {
    event.user = event.user.id !== undefined ? { id: event.user.id } : {};
  }
  if (event.message) event.message = redactText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = redactText(ex.value);
  }
  if (event.transaction) event.transaction = stripQuery(event.transaction);
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map((b) => scrubBreadcrumb(b))
      .filter((b): b is ScrubbableBreadcrumb => b !== null);
  }
  // `extra` is free-form; nothing we send relies on it.
  delete event.extra;
  return event;
}
