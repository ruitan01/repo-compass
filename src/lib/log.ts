/**
 * A log-safe description of an unexpected error: its name and message only.
 * Never logs request headers, tokens, causes or stack traces.
 */
export function describeError(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : "unknown error";
}
