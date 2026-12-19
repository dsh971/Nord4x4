import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type SQLiteColumn,
} from 'drizzle-orm/sqlite-core';

import {
  CASUAL_EFFORTS,
  CASUAL_LENGTHS,
  EASY_ROW_LENGTHS,
  LEVELS,
  MAX_HEART_RATE_SOURCES,
  ROWING_PATHS,
} from '../../domain/profile/profile';
import { ENJOYMENT_RATINGS, ROW_KINDS } from '../../domain/rows/rowRecord';
import { ROW_OUTCOMES } from '../../domain/session/outcome';

// Every constrained column has a CHECK built from the domain's own list of values, so a row read
// back is one the app could have written. The CHECKs that run are the generated migrations', so a
// new value means editing the domain and generating a migration (SQLite rebuilds the table to change
// a CHECK); a test fails while schema.ts and the migrations disagree.
//
// SQLite passes a CHECK that comes out NULL, so every comparison on a nullable column says
// `is not null` first.

/** `column in (…)`, from the app's own constants (a CHECK can't take bound parameters). */
function isOneOf(column: SQLiteColumn, values: readonly (string | number)[]): SQL {
  const list = values.map((value) => (typeof value === 'number' ? `${value}` : `'${value}'`));
  return sql`${column} in (${sql.raw(list.join(', '))})`;
}

function isBoolean(column: SQLiteColumn): SQL {
  return sql`${column} in (0, 1)`;
}

function isShare(column: SQLiteColumn): SQL {
  return sql`${column} between 0 and 1`;
}

/** Which row: a voyage session by index, a casual row by effort and length, or Row freely. */
const identityColumns = {
  kind: text('kind', { enum: ROW_KINDS }).notNull(),
  sessionIndex: integer('session_index'),
  casualEffort: text('casual_effort', { enum: CASUAL_EFFORTS }),
  casualLength: integer('casual_length'),
};

/** The CHECK that keeps a row identity's columns one of the three shapes `RowIdentity` allows. */
function identityCheck(name: string, table: { [K in keyof typeof identityColumns]: SQLiteColumn }) {
  return check(
    name,
    sql`(${table.kind} = 'voyage'
        and ${table.sessionIndex} is not null and ${table.sessionIndex} >= 0
        and ${table.casualEffort} is null and ${table.casualLength} is null)
      or (${table.kind} = 'casual' and ${table.sessionIndex} is null
        and ${table.casualEffort} is not null and ${isOneOf(table.casualEffort, CASUAL_EFFORTS)}
        and ${table.casualLength} is not null and ${isOneOf(table.casualLength, CASUAL_LENGTHS)})
      or (${table.kind} = 'free' and ${table.sessionIndex} is null
        and ${table.casualEffort} is null and ${table.casualLength} is null)`,
  );
}

/** The rower's profile: one row, id 1 (R47). */
export const profile = sqliteTable(
  'profile',
  {
    id: integer('id').primaryKey(),
    path: text('path', { enum: ROWING_PATHS }).notNull(),
    name: text('name').notNull(),
    level: text('level', { enum: LEVELS }).notNull(),
    maxHeartRateSource: text('max_heart_rate_source', { enum: MAX_HEART_RATE_SOURCES }).notNull(),
    maxHeartRateBpm: integer('max_heart_rate_bpm').notNull(),
    age: integer('age'),
    takesHeartRateMedication: integer('takes_heart_rate_medication', { mode: 'boolean' }),
    warningAcknowledgedAtMs: integer('warning_acknowledged_at_ms'),
    // One bit per weekday, bit 0 for Sunday (`Date.getDay()`).
    rowingDays: integer('rowing_days').notNull(),
    easyRowLength: integer('easy_row_length').notNull(),
    lastCasualEffort: text('last_casual_effort', { enum: CASUAL_EFFORTS }),
    lastCasualLength: integer('last_casual_length'),
    soundSea: real('sound_sea').notNull(),
    soundDrum: real('sound_drum').notNull(),
    soundCrew: real('sound_crew').notNull(),
    soundSignals: real('sound_signals').notNull(),
    isStrokeDemoOn: integer('is_stroke_demo_on', { mode: 'boolean' }).notNull(),
    getSeatedHoldMs: integer('get_seated_hold_ms').notNull(),
  },
  (table) => [
    check('profile_single_row', sql`${table.id} = 1`),
    check('profile_path', isOneOf(table.path, ROWING_PATHS)),
    check('profile_level', isOneOf(table.level, LEVELS)),
    check(
      'profile_max_heart_rate',
      sql`${table.maxHeartRateBpm} > 0
        and ((${table.maxHeartRateSource} = 'known' and ${table.age} is null)
          or (${table.maxHeartRateSource} = 'age' and ${table.age} is not null and ${table.age} > 0))`,
    ),
    check(
      'profile_medication',
      sql`${table.takesHeartRateMedication} is null or ${isBoolean(table.takesHeartRateMedication)}`,
    ),
    check('profile_rowing_days', sql`${table.rowingDays} between 0 and 127`),
    check('profile_easy_row_length', isOneOf(table.easyRowLength, EASY_ROW_LENGTHS)),
    check(
      'profile_last_casual_row',
      sql`(${table.lastCasualEffort} is null and ${table.lastCasualLength} is null)
        or (${table.lastCasualEffort} is not null and ${isOneOf(table.lastCasualEffort, CASUAL_EFFORTS)}
          and ${table.lastCasualLength} is not null
          and ${isOneOf(table.lastCasualLength, CASUAL_LENGTHS)})`,
    ),
    check(
      'profile_sound_mix',
      sql`${isShare(table.soundSea)} and ${isShare(table.soundDrum)}
        and ${isShare(table.soundCrew)} and ${isShare(table.soundSignals)}`,
    ),
    check('profile_stroke_demo', isBoolean(table.isStrokeDemoOn)),
    check('profile_get_seated_hold', sql`${table.getSeatedHoldMs} >= 0`),
  ],
);

/** Each voyage set out on; the latest is the current one. A restart begins a new one (R47). */
export const voyages = sqliteTable('voyages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  startedAtMs: integer('started_at_ms').notNull(),
});

/** Every saved row (R63). */
export const rows = sqliteTable(
  'rows',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    voyageId: integer('voyage_id')
      .notNull()
      .references(() => voyages.id),
    ...identityColumns,
    path: text('path', { enum: ROWING_PATHS }).notNull(),
    startedAtMs: integer('started_at_ms').notNull(),
    day: text('day').notNull(),
    plannedMs: integer('planned_ms'),
    rowedMs: integer('rowed_ms').notNull(),
    outcome: text('outcome', { enum: ROW_OUTCOMES }).notNull(),
    enjoyment: integer('enjoyment'),
    distanceMetres: real('distance_metres'),
  },
  (table) => [
    identityCheck('rows_identity', table),
    check('rows_path', isOneOf(table.path, ROWING_PATHS)),
    check('rows_outcome', isOneOf(table.outcome, ROW_OUTCOMES)),
    check(
      'rows_enjoyment',
      sql`${table.enjoyment} is null or ${isOneOf(table.enjoyment, ENJOYMENT_RATINGS)}`,
    ),
    check('rows_day', sql`${table.day} glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`),
    check(
      'rows_lengths',
      sql`${table.rowedMs} >= 0 and (${table.plannedMs} is null or ${table.plannedMs} > 0)
        and (${table.distanceMetres} is null or ${table.distanceMetres} >= 0)`,
    ),
    // A row is known by its voyage and start time, so saving the same row twice (a double tap, or a
    // resume after a kill) is refused, while a session rowed again is a new row (R60's Ease back in).
    uniqueIndex('rows_voyage_start').on(table.voyageId, table.startedAtMs),
  ],
);

/** Heart-rate readings, by row and time into it. */
export const heartRateSamples = sqliteTable(
  'heart_rate_samples',
  {
    rowId: integer('row_id')
      .notNull()
      .references(() => rows.id, { onDelete: 'cascade' }),
    atMs: integer('at_ms').notNull(),
    bpm: integer('bpm').notNull(),
  },
  (table) => [
    check('heart_rate_samples_reading', sql`${table.atMs} >= 0 and ${table.bpm} > 0`),
    index('heart_rate_samples_row').on(table.rowId, table.atMs),
  ],
);

/** The unfinished row's checkpoint: one row, id 1, written every 10 s and cleared at the end (KTD4). */
export const checkpoint = sqliteTable(
  'checkpoint',
  {
    id: integer('id').primaryKey(),
    voyageId: integer('voyage_id')
      .notNull()
      .references(() => voyages.id),
    ...identityColumns,
    startedAtMs: integer('started_at_ms').notNull(),
    // The session's own versioned value, read back through parseCheckpoint.
    checkpointJson: text('checkpoint_json').notNull(),
  },
  (table) => [
    check('checkpoint_single_row', sql`${table.id} = 1`),
    identityCheck('checkpoint_identity', table),
  ],
);
