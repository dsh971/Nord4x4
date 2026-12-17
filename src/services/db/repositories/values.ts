// Narrowing for numbers stored in columns whose CHECK constraint already limits them: the database
// is the boundary, so a value outside the set means a corrupt file, reported rather than guessed at.

/** The value, typed as one of `allowed`; throws if it isn't. */
export function oneOf<T extends number>(value: number, allowed: readonly T[], column: string): T {
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) {
    throw new Error(`${column} holds ${value}, not one of ${allowed.join(', ')}`);
  }
  return match;
}

/** Like `oneOf`, for a nullable column. */
export function oneOfOrNull<T extends number>(
  value: number | null,
  allowed: readonly T[],
  column: string,
): T | null {
  return value === null ? null : oneOf(value, allowed, column);
}
