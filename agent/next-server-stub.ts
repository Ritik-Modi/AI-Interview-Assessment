// Stands in for 'next/server' in the worker bundle (scripts/agent-build.mjs).
// The worker runs outside Next, so there is no request scope: after() throws,
// and lib/analytics/server.ts then sends the event right away.
export function after(): never {
  throw new Error('after() is only available inside a Next.js request');
}
