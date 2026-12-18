/** An error's message for the screen, without the "Error: " prefix `String(error)` adds. */
export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
