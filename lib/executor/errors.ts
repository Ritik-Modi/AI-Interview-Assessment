/** The runner is down or misconfigured. Not the user's code's fault, so the API answers 503. */
export class ExecutorUnavailableError extends Error {}
