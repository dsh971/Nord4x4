import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';

import { migrateWithForeignKeysOff, type Database } from './database';
import { createDatabaseHandle } from './databaseHandle';
import { useDatabaseState, type DatabaseState } from './databaseState';
import migrations from './migrations/migrations';
import * as schema from './schema';

// In the app's container, so iPhone backups include it (KTD20).
const DATABASE_NAME = 'nor4x4.db';

const handle = createDatabaseHandle(openAndMigrate);

/**
 * The app's database on the phone. Throws until `useDatabaseMigrations` has brought its tables up to
 * date, so no screen can read a table that isn't there yet.
 */
export function getDatabase(): Database {
  return handle.get();
}

/**
 * Opens the database and brings its tables up to date, once per launch: `ready`, or `failed` with the
 * error that stopped it, whether opening the file or a migration. A later mount retries.
 */
export function useDatabaseMigrations(): DatabaseState {
  return useDatabaseState(handle);
}

async function openAndMigrate(): Promise<Database> {
  const connection = openDatabaseSync(DATABASE_NAME);
  try {
    const db = drizzle(connection, { schema });
    await migrateWithForeignKeysOff(
      { exec: (sql) => connection.execSync(sql), all: (sql) => connection.getAllSync(sql) },
      () => migrate(db, migrations),
    );
    return db;
  } catch (error) {
    // The retry opens its own connection.
    connection.closeSync();
    throw error;
  }
}
