import { sql, TransactionRollbackError } from 'drizzle-orm';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '../../design/components/Text';
import { colors, space } from '../../design/tokens';
import type { Profile } from '../../domain/profile/profile';
import type { RowCheckpoint, RowRecord } from '../../domain/rows/rowRecord';
import { getDatabase, useDatabaseMigrations } from '../../services/db/client';
import type { Database } from '../../services/db/database';
import {
  readCheckpoint,
  saveCheckpoint,
} from '../../services/db/repositories/checkpointRepository';
import { readProfile, saveProfile } from '../../services/db/repositories/profileRepository';
import { readRows, saveRow } from '../../services/db/repositories/rowRepository';
import { readRoutePosition, startVoyage } from '../../services/db/repositories/voyageRepository';

const CHECK_PROFILE: Profile = {
  path: 'fourByFour',
  name: 'Database check',
  level: 'beginner',
  maxHeartRate: { source: 'age', age: 40, bpm: 180 },
  takesHeartRateMedication: false,
  warningAcknowledgedAtMs: null,
  rowingDays: [1, 3, 5],
  easyRowLength: 30,
  lastCasualRow: { effort: 'easy', length: 20 },
  soundMix: { sea: 1, drum: 1, crew: 1, signals: 1 },
  isStrokeDemoOn: true,
  getSeatedHoldMs: 20_000,
};

const CHECK_CHECKPOINT: RowCheckpoint = {
  row: { kind: 'voyage', sessionIndex: 0 },
  startedAtMs: 1_765_800_000_000,
  checkpoint: {
    version: 1,
    phase: 'rowing',
    sessionMs: 120_000,
    emittedThroughMs: 120_000,
    savedAtWallMs: 1_765_800_120_000,
  },
};

const CHECK_ROW: RowRecord = {
  row: { kind: 'voyage', sessionIndex: 0 },
  path: 'fourByFour',
  startedAtMs: CHECK_CHECKPOINT.startedAtMs,
  day: '2025-12-15',
  plannedMs: 1_800_000,
  rowedMs: 1_800_000,
  outcome: 'completed',
  enjoyment: 4,
  distanceMetres: 6_120,
  // Two batches' worth, so the phone's driver runs the batched insert.
  heartRateSamples: Array.from({ length: 600 }, (_, second) => ({
    atMs: second * 1000,
    bpm: 110 + (second % 50),
  })),
};

/**
 * Exercises every repository on the real database, inside a transaction it rolls back, so the
 * rower's own data is never touched: foreign keys on, then the profile, checkpoint, a row with its
 * samples, the route, and the row's checkpoint cleared. Throws at the first value that doesn't come
 * back as saved.
 */
export function checkDatabaseRoundTrip(db: Database): void {
  expectSame('PRAGMA foreign_keys', db.get(sql`PRAGMA foreign_keys`), { foreign_keys: 1 });
  try {
    db.transaction((tx) => {
      saveProfile(tx, CHECK_PROFILE);
      expectSame('The profile', readProfile(tx), CHECK_PROFILE);

      const voyageId = startVoyage(tx, CHECK_ROW.startedAtMs);
      saveCheckpoint(tx, voyageId, CHECK_CHECKPOINT);
      expectSame('The checkpoint', readCheckpoint(tx), { ...CHECK_CHECKPOINT, voyageId });

      const id = saveRow(tx, voyageId, CHECK_ROW);
      expectSame('The row', readRows(tx, voyageId), [{ ...CHECK_ROW, id }]);
      expectSame('The route position', readRoutePosition(tx, voyageId), 1);
      expectSame('The checkpoint after saving its row', readCheckpoint(tx), null);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
}

function expectSame(what: string, actual: unknown, expected: unknown): void {
  if (!isSameValue(actual, expected)) {
    throw new Error(`${what} came back changed: ${JSON.stringify(actual)?.slice(0, 200)}`);
  }
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return a === b;
  const aKeys = Object.keys(a);
  return (
    aKeys.length === Object.keys(b).length &&
    aKeys.every((key) => key in b && isSameValue(Reflect.get(a, key), Reflect.get(b, key)))
  );
}

type CheckResult = { isOk: true } | { isOk: false; message: string };

/** Dev check (U8): runs the migrations on the phone's database, then a round trip. */
export function DatabaseCheckScreen() {
  const migrations = useDatabaseMigrations();
  // Re-run only when the migrations finish; the round trip rolls back, so running it twice is harmless.
  const result = useMemo((): CheckResult | null => {
    if (migrations.error !== undefined) {
      return { isOk: false, message: `Migrations failed: ${migrations.error.message}` };
    }
    if (!migrations.success) return null;
    try {
      checkDatabaseRoundTrip(getDatabase());
      return { isOk: true };
    } catch (error) {
      return { isOk: false, message: `Round trip failed: ${String(error)}` };
    }
  }, [migrations.error, migrations.success]);

  return (
    <SafeAreaView style={styles.screen}>
      <Text variant="headline">
        {result === null
          ? 'Checking the database…'
          : result.isOk
            ? 'Database OK'
            : 'The database check failed'}
      </Text>
      {result?.isOk === false ? (
        <Text variant="body" color="textSecondary" testID="database-check-error">
          {result.message}
        </Text>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: space.md, padding: space.lg, backgroundColor: colors.paper },
});
