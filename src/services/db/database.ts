import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/**
 * The database the repositories work on: synchronous, as both expo-sqlite on the phone and
 * better-sqlite3 in the tests are. Its run result is left open, since the two drivers' differ.
 */
export type Database = BaseSQLiteDatabase<'sync', unknown, typeof schema>;

/** What the migration runner needs from a raw connection, whichever driver opened it. */
export type MigrationConnection = {
  /** Runs SQL that returns nothing. */
  exec(sql: string): void;
  /** Runs a query and returns its rows. */
  all(sql: string): readonly unknown[];
};

/**
 * Runs the migrations with foreign keys off, and always turns them back on. Drizzle runs migrations
 * inside one transaction, where SQLite ignores `PRAGMA foreign_keys`, so drizzle-kit's own off-and-on
 * around a table rebuild does nothing: with keys on, dropping the old `rows` would cascade and delete
 * every heart-rate sample. When a migration was applied, it then checks every reference still holds,
 * and throws if one doesn't; a launch with nothing to apply skips that scan.
 */
export async function migrateWithForeignKeysOff(
  connection: MigrationConnection,
  runMigrations: () => void | Promise<void>,
): Promise<void> {
  const appliedBefore = countAppliedMigrations(connection);
  connection.exec('PRAGMA foreign_keys = OFF');
  try {
    await runMigrations();
  } finally {
    connection.exec('PRAGMA foreign_keys = ON');
  }
  if (countAppliedMigrations(connection) === appliedBefore) return;
  const broken = connection.all('PRAGMA foreign_key_check').length;
  if (broken > 0) {
    throw new Error(`The migrations left ${broken} references with nothing to point at`);
  }
}

// Drizzle records each applied migration in __drizzle_migrations, which the first run creates.
function countAppliedMigrations(connection: MigrationConnection): number {
  const hasTable = connection.all(
    "select 1 from sqlite_master where type = 'table' and name = '__drizzle_migrations'",
  );
  if (hasTable.length === 0) return 0;
  const [row] = connection.all('select count(*) as count from __drizzle_migrations');
  if (
    typeof row !== 'object' ||
    row === null ||
    !('count' in row) ||
    typeof row.count !== 'number'
  ) {
    throw new Error(`Counting applied migrations returned ${JSON.stringify(row)}`);
  }
  return row.count;
}
