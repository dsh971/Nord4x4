/** Test database connections still open; `closeTestDatabases.ts` closes them after each test. */
export const openConnections = new Set<{ close(): unknown }>();
