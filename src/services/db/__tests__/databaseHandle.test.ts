import type { Database } from '../database';
import { createDatabaseHandle } from '../databaseHandle';
import { openTestDatabase } from '../testing/openTestDatabase';

describe('the database handle (U8)', () => {
  it('refuses to hand out the database until it has opened and migrated', async () => {
    const { db } = await openTestDatabase();
    const handle = createDatabaseHandle(async () => db);

    expect(handle.isReady()).toBe(false);
    expect(() => handle.get()).toThrow(/isn't ready/);

    await handle.prepare();
    expect(handle.get()).toBe(db);
  });

  it('opens once, however many screens ask at the same time', async () => {
    const { db } = await openTestDatabase();
    const openAndMigrate = jest.fn(async () => db);
    const handle = createDatabaseHandle(openAndMigrate);

    await Promise.all([handle.prepare(), handle.prepare(), handle.prepare()]);
    expect(openAndMigrate).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'the file fails to open, before any await',
      (): Promise<Database> => {
        throw new Error('unable to open database file');
      },
    ],
    [
      'a migration fails',
      async (): Promise<Database> => {
        throw new Error('unable to open database file');
      },
    ],
  ])('reports the error when %s, then succeeds on the next try', async (_, fails) => {
    const { db } = await openTestDatabase();
    const openAndMigrate = jest
      .fn<Promise<Database>, []>()
      .mockImplementationOnce(fails)
      .mockImplementationOnce(async () => db);
    const handle = createDatabaseHandle(openAndMigrate);

    await expect(handle.prepare()).rejects.toThrow('unable to open database file');
    expect(handle.isReady()).toBe(false);

    await expect(handle.prepare()).resolves.toBe(db);
    expect(handle.get()).toBe(db);
  });
});
