import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { Profile } from '../../../domain/profile/profile';
import type { RowCheckpoint, RowRecord } from '../../../domain/rows/rowRecord';
import type { SessionCheckpoint } from '../../../domain/session/checkpoint';
import { migrateWithForeignKeysOff } from '../database';
import {
  clearCheckpoint,
  readCheckpoint,
  saveCheckpoint,
} from '../repositories/checkpointRepository';
import { readProfile, saveProfile } from '../repositories/profileRepository';
import { readRows, saveRow } from '../repositories/rowRepository';
import {
  readCurrentVoyageId,
  readRoutePosition,
  startVoyage,
} from '../repositories/voyageRepository';
import * as schema from '../schema';
import {
  migrationConnection,
  MIGRATIONS_FOLDER,
  openTestDatabase,
} from '../testing/openTestDatabase';

const PROFILE: Profile = {
  path: 'casual',
  name: 'Sigrid',
  level: 'beginner',
  maxHeartRate: { source: 'age', age: 52, bpm: 168 },
  takesHeartRateMedication: true,
  warningAcknowledgedAtMs: 1_765_800_000_000,
  rowingDays: [1, 3, 5],
  easyRowLength: 30,
  lastCasualRow: { effort: 'intermediate', length: 45 },
  soundMix: { sea: 0.8, drum: 1, crew: 0.5, signals: 1 },
  isStrokeDemoOn: false,
  getSeatedHoldMs: 30_000,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const STARTED_AT_MS = 1_765_800_000_000;

function row(overrides: Partial<RowRecord> = {}): RowRecord {
  return {
    row: { kind: 'voyage', sessionIndex: 0 },
    path: 'fourByFour',
    startedAtMs: STARTED_AT_MS,
    day: '2025-12-15',
    plannedMs: 30 * 60_000,
    rowedMs: 30 * 60_000,
    outcome: 'completed',
    enjoyment: 4,
    distanceMetres: null,
    heartRateSamples: [],
    ...overrides,
  };
}

function samplesEverySecond(count: number) {
  return Array.from({ length: count }, (_, second) => ({
    atMs: second * 1000,
    bpm: 120 + (second % 40),
  }));
}

const CHECKPOINT: SessionCheckpoint = {
  version: 1,
  phase: 'paused',
  pauseReason: 'longPress',
  sessionMs: 754_000,
  emittedThroughMs: 750_000,
  savedAtWallMs: STARTED_AT_MS + 754_000,
};

const ROW_CHECKPOINT: RowCheckpoint = {
  row: { kind: 'voyage', sessionIndex: 0 },
  startedAtMs: STARTED_AT_MS,
  checkpoint: CHECKPOINT,
};

function countOf(connection: { prepare(sql: string): { get(): unknown } }, table: string) {
  return connection.prepare(`select count(*) as count from ${table}`).get();
}

describe('the profile (U8)', () => {
  it('reads back exactly what was saved, the medication flag and last casual row included', async () => {
    const { db } = await openTestDatabase();
    expect(readProfile(db)).toBeNull();

    saveProfile(db, PROFILE);
    expect(readProfile(db)).toEqual(PROFILE);
  });

  it('keeps an unanswered medication question, a known max, Sunday and Saturday, and no casual row', async () => {
    const { db } = await openTestDatabase();
    const unanswered: Profile = {
      ...PROFILE,
      path: 'fourByFour',
      maxHeartRate: { source: 'known', bpm: 181 },
      takesHeartRateMedication: null,
      warningAcknowledgedAtMs: null,
      rowingDays: [0, 6],
      lastCasualRow: null,
    };
    saveProfile(db, unanswered);
    expect(readProfile(db)).toEqual(unanswered);
  });

  it('replaces the saved profile rather than adding a second one', async () => {
    const { db, connection } = await openTestDatabase();
    saveProfile(db, PROFILE);
    saveProfile(db, { ...PROFILE, name: 'Sigrid H.', easyRowLength: 45 });

    expect(readProfile(db)).toMatchObject({ name: 'Sigrid H.', easyRowLength: 45 });
    expect(countOf(connection, 'profile')).toEqual({ count: 1 });
  });

  it('reports a last casual effort off the list as a corrupt file rather than reading it', async () => {
    const { db, connection } = await openTestDatabase();
    saveProfile(db, PROFILE);
    connection.pragma('ignore_check_constraints = ON');
    connection.exec("update profile set last_casual_effort = 'brutal'");

    expect(() => readProfile(db)).toThrow(
      'last_casual_effort holds brutal, not one of easy, intermediate, hard',
    );
  });

  it('refuses a sound level outside 0 to 1 when saving, not when reading', async () => {
    const { db } = await openTestDatabase();
    const tooLoud = { ...PROFILE, soundMix: { ...PROFILE.soundMix, sea: 1.5 } };

    expect(() => saveProfile(db, tooLoud)).toThrow(/CHECK constraint failed: profile_sound_mix/);
    expect(readProfile(db)).toBeNull();
  });
});

describe('rows and the route (U8, R54, R62)', () => {
  it('reloads a row with 300 heart-rate samples, all of them in order', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    const samples = samplesEverySecond(300);
    // Saved out of order, so the reload has to sort them.
    const id = saveRow(db, voyageId, row({ heartRateSamples: [...samples].reverse() }));

    const [saved] = readRows(db, voyageId);
    expect(saved?.id).toBe(id);
    expect(saved?.heartRateSamples).toEqual(samples);
  });

  it('stores a Partly rowed try without moving the ship, then the completed row of the same session', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(db, voyageId, row({ rowedMs: 11 * 60_000, outcome: 'partlyRowed' }));
    expect(readRoutePosition(db, voyageId)).toBe(0);

    saveRow(db, voyageId, row({ startedAtMs: STARTED_AT_MS + DAY_MS, day: '2025-12-16' }));
    expect(readRows(db, voyageId).map((saved) => saved.outcome)).toEqual([
      'partlyRowed',
      'completed',
    ]);
    expect(readRoutePosition(db, voyageId)).toBe(1);
  });

  it('saves a session rowed again (R60 Ease back in) as a new row that moves the ship', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(db, voyageId, row());
    saveRow(
      db,
      voyageId,
      row({ row: { kind: 'voyage', sessionIndex: 1 }, startedAtMs: STARTED_AT_MS + DAY_MS }),
    );

    // Back after ten days, easing back in: session 0 again.
    saveRow(db, voyageId, row({ startedAtMs: STARTED_AT_MS + 12 * DAY_MS, day: '2025-12-27' }));
    expect(readRoutePosition(db, voyageId)).toBe(3);
  });

  it.each([
    ['a voyage session', row()],
    ['a casual row', row({ row: { kind: 'casual', effort: 'easy', length: 30 }, path: 'casual' })],
  ])('refuses to save %s twice, so the ship moves once for it', async (_, record) => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(db, voyageId, record);

    expect(() => saveRow(db, voyageId, record)).toThrow(/UNIQUE constraint failed/);
    expect(readRoutePosition(db, voyageId)).toBe(1);
  });

  it('refuses a row for a voyage that was never started', async () => {
    const { db } = await openTestDatabase();

    expect(() => saveRow(db, 99, row())).toThrow(/FOREIGN KEY constraint failed/);
  });

  it.each([
    ['a voyage row with no session index', "'voyage', null, null, null"],
    ['a casual row with no effort or length', "'casual', null, null, null"],
    ['a casual row with an effort but no length', "'casual', null, 'easy', null"],
  ])('refuses %s, which SQLite would pass as a NULL CHECK', async (_, identity) => {
    const { db, connection } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    const insert = `insert into rows (voyage_id, kind, session_index, casual_effort, casual_length,
      path, started_at_ms, day, rowed_ms, outcome)
      values (${voyageId}, ${identity}, 'casual', 1, '2025-12-15', 1, 'completed')`;

    expect(() => connection.exec(insert)).toThrow(/CHECK constraint failed: rows_identity/);
  });

  it('reports a saved casual effort off the list as a corrupt file rather than reading it', async () => {
    const { db, connection } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(
      db,
      voyageId,
      row({ row: { kind: 'casual', effort: 'easy', length: 30 }, path: 'casual' }),
    );
    connection.pragma('ignore_check_constraints = ON');
    connection.exec("update rows set casual_effort = 'brutal'");

    expect(() => readRows(db, voyageId)).toThrow(/casual_effort holds brutal, not one of easy/);
  });

  it('moves the ship one stop for a casual row, whatever its effort and length, but not for Row freely', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(
      db,
      voyageId,
      row({ row: { kind: 'casual', effort: 'hard', length: 20 }, path: 'casual' }),
    );
    saveRow(
      db,
      voyageId,
      row({ row: { kind: 'free' }, plannedMs: null, startedAtMs: STARTED_AT_MS + DAY_MS }),
    );

    expect(readRows(db, voyageId).map((saved) => saved.row)).toEqual([
      { kind: 'casual', effort: 'hard', length: 20 },
      { kind: 'free' },
    ]);
    expect(readRoutePosition(db, voyageId)).toBe(1);
  });

  it('starts a restarted voyage at the first stop, keeping the old voyage’s rows', async () => {
    const { db } = await openTestDatabase();
    expect(readCurrentVoyageId(db)).toBeNull();
    const first = startVoyage(db, STARTED_AT_MS);
    saveRow(db, first, row());

    const second = startVoyage(db, STARTED_AT_MS + DAY_MS);
    expect(readCurrentVoyageId(db)).toBe(second);
    expect(readRoutePosition(db, second)).toBe(0);
    expect(readRows(db, first)).toHaveLength(1);
  });

  it('keeps none of a row whose samples fail part way, and leaves its checkpoint for a resume', async () => {
    const { db, connection } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveCheckpoint(db, voyageId, ROW_CHECKPOINT);
    // The row and the first batch of samples go in; the second batch holds a zero bpm.
    const samples = samplesEverySecond(600).map((sample, index) =>
      index === 550 ? { ...sample, bpm: 0 } : sample,
    );

    expect(() => saveRow(db, voyageId, row({ heartRateSamples: samples }))).toThrow(
      /CHECK constraint failed: heart_rate_samples_reading/,
    );
    expect(countOf(connection, 'rows')).toEqual({ count: 0 });
    expect(countOf(connection, 'heart_rate_samples')).toEqual({ count: 0 });
    expect(readCheckpoint(db)).not.toBeNull();
  });
});

describe('the checkpoint (U8, KTD4)', () => {
  it('reads back the saved checkpoint, its row and voyage, until it is cleared', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    expect(readCheckpoint(db)).toBeNull();

    saveCheckpoint(db, voyageId, {
      row: { kind: 'casual', effort: 'easy', length: 60 },
      startedAtMs: STARTED_AT_MS - DAY_MS,
      checkpoint: { ...CHECKPOINT, phase: 'rowing' },
    });
    saveCheckpoint(db, voyageId, { ...ROW_CHECKPOINT, row: { kind: 'voyage', sessionIndex: 7 } });
    expect(readCheckpoint(db)).toEqual({
      ...ROW_CHECKPOINT,
      row: { kind: 'voyage', sessionIndex: 7 },
      voyageId,
    });

    clearCheckpoint(db);
    expect(readCheckpoint(db)).toBeNull();
  });

  it('clears the checkpoint when its row is saved, in the same transaction', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveCheckpoint(db, voyageId, ROW_CHECKPOINT);

    saveRow(db, voyageId, row());
    expect(readCheckpoint(db)).toBeNull();
  });

  it('keeps the checkpoint when a different row is saved', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveCheckpoint(db, voyageId, ROW_CHECKPOINT);

    saveRow(
      db,
      voyageId,
      row({ row: { kind: 'free' }, plannedMs: null, startedAtMs: STARTED_AT_MS + 1 }),
    );
    expect(readCheckpoint(db)).toEqual({ ...ROW_CHECKPOINT, voyageId });
  });

  it('refuses a checkpoint row the app could never write', async () => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    const negativeIndex = { kind: 'voyage', sessionIndex: -1 } as const;

    expect(() => saveCheckpoint(db, voyageId, { ...ROW_CHECKPOINT, row: negativeIndex })).toThrow(
      /CHECK constraint failed: checkpoint_identity/,
    );
  });

  it.each([
    ['a checkpoint of a later version', '{"version":2}', /Unsupported checkpoint version/],
    ['a checkpoint that is not JSON', '{"version":1,', /The checkpoint isn't JSON/],
  ])('reports %s rather than resuming from a guess', async (_, checkpointJson, message) => {
    const { db } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    db.insert(schema.checkpoint)
      .values({ id: 1, voyageId, kind: 'free', startedAtMs: STARTED_AT_MS, checkpointJson })
      .run();

    expect(() => readCheckpoint(db)).toThrow(message);
  });
});

describe('migrations (U8)', () => {
  it('runs as a no-op the second time, keeping what was saved', async () => {
    const { db } = await openTestDatabase();
    saveProfile(db, PROFILE);

    expect(() => migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })).not.toThrow();
    expect(readProfile(db)).toEqual(PROFILE);
  });

  it('keeps every heart-rate sample through a later migration that rebuilds the rows table', async () => {
    const { db, connection } = await openTestDatabase();
    const voyageId = startVoyage(db, STARTED_AT_MS);
    saveRow(db, voyageId, row({ heartRateSamples: samplesEverySecond(3) }));

    // drizzle-kit's shape for a table SQLite can't alter in place: copy, drop the old, rename.
    const folder = withLaterMigration([
      `CREATE TABLE \`__new_rows\` (
        \`id\` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
        \`voyage_id\` integer NOT NULL REFERENCES \`voyages\`(\`id\`),
        \`kind\` text NOT NULL, \`session_index\` integer, \`casual_effort\` text,
        \`casual_length\` integer, \`path\` text NOT NULL, \`started_at_ms\` integer NOT NULL,
        \`day\` text NOT NULL, \`planned_ms\` integer, \`rowed_ms\` integer NOT NULL,
        \`outcome\` text NOT NULL, \`enjoyment\` integer, \`distance_metres\` real
      );`,
      'INSERT INTO `__new_rows` SELECT * FROM `rows`;',
      'DROP TABLE `rows`;',
      'ALTER TABLE `__new_rows` RENAME TO `rows`;',
    ]);

    await migrateWithForeignKeysOff(migrationConnection(connection), () =>
      migrate(db, { migrationsFolder: folder }),
    );
    expect(countOf(connection, 'heart_rate_samples')).toEqual({ count: 3 });
  });

  it('throws when a migration leaves a reference with nothing to point at', async () => {
    const { db, connection } = await openTestDatabase();
    const folder = withLaterMigration([
      'INSERT INTO `heart_rate_samples` (`row_id`, `at_ms`, `bpm`) VALUES (99, 0, 120);',
    ]);

    await expect(
      migrateWithForeignKeysOff(migrationConnection(connection), () =>
        migrate(db, { migrationsFolder: folder }),
      ),
    ).rejects.toThrow('The migrations left 1 references with nothing to point at');
  });

  it('turns foreign keys back on when a migration fails', async () => {
    const { db, connection } = await openTestDatabase();
    const folder = withLaterMigration(['DROP TABLE `no_such_table`;']);

    await expect(
      migrateWithForeignKeysOff(migrationConnection(connection), () =>
        migrate(db, { migrationsFolder: folder }),
      ),
    ).rejects.toThrow(/Failed to run the query 'DROP TABLE `no_such_table`/);
    expect(connection.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});

type JournalEntry = {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
};

/** A copy of the app's migrations with one more after them, made of these statements. */
function withLaterMigration(statements: readonly string[]): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'nor4x4-migrations-'));
  cpSync(MIGRATIONS_FOLDER, folder, { recursive: true });
  writeFileSync(
    path.join(folder, '0001_later.sql'),
    statements.join('\n--> statement-breakpoint\n'),
  );
  const journalPath = path.join(folder, 'meta', '_journal.json');
  const journal: { entries: JournalEntry[] } = JSON.parse(readFileSync(journalPath, 'utf8'));
  const last = journal.entries.at(-1);
  if (last === undefined) throw new Error('The migrations journal has no entries');
  journal.entries.push({ ...last, idx: last.idx + 1, when: last.when + 1, tag: '0001_later' });
  writeFileSync(journalPath, JSON.stringify(journal));
  return folder;
}
