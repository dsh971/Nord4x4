import type { Database } from './database';

/** The app's one database: ready once it has opened and migrated, and retried after a failure. */
export type DatabaseHandle = {
  /** The database; throws until `prepare` has succeeded, so nothing reads a table that isn't there. */
  get(): Database;
  isReady(): boolean;
  /** Opens and migrates the database once; a failed attempt is forgotten, so the next call retries. */
  prepare(): Promise<Database>;
};

/** A handle that opens the database with `openAndMigrate`, at most one attempt at a time. */
export function createDatabaseHandle(openAndMigrate: () => Promise<Database>): DatabaseHandle {
  let ready: Database | null = null;
  let preparing: Promise<Database> | null = null;
  return {
    get() {
      if (ready === null)
        throw new Error("The database isn't ready: it hasn't opened and migrated");
      return ready;
    },
    isReady: () => ready !== null,
    prepare() {
      if (ready !== null) return Promise.resolve(ready);
      // Started from a resolved promise, so even a synchronous throw in openAndMigrate settles after
      // `preparing` is assigned, and the reset below takes effect.
      preparing ??= Promise.resolve()
        .then(openAndMigrate)
        .then(
          (db) => {
            ready = db;
            return db;
          },
          (error: unknown) => {
            preparing = null;
            throw error;
          },
        );
      return preparing;
    },
  };
}
