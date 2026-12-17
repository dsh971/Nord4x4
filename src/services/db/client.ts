import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import { migrateWithForeignKeysOff, type Database } from './database';
import { createDatabaseHandle } from './databaseHandle';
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
 * Opens the database and brings its tables up to date, once per launch: `success` when it's ready,
 * or the `error` that stopped it, whether opening the file or a migration. A later mount retries.
 */
export function useDatabaseMigrations(): { success: boolean; error?: Error } {
  const [state, setState] = useState<{ success: boolean; error?: Error }>({
    success: handle.isReady(),
  });
  useEffect(() => {
    if (handle.isReady()) return;
    let isCurrent = true;
    handle.prepare().then(
      () => {
        if (isCurrent) setState({ success: true });
      },
      (error: unknown) => {
        if (isCurrent) {
          setState({
            success: false,
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, []);
  return state;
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
