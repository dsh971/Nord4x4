/** Test database connections still open; a Jest setup file closes them after each test. */
export const openConnections = new Set<{ close(): unknown }>();

/** Closes every test database connection still open. */
export function closeOpenConnections(): void {
  openConnections.forEach((connection) => connection.close());
  openConnections.clear();
}
