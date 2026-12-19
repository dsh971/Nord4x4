import { SLICE_PLAN } from '../../../content/slicePlan';
import { FAKE_MAX_HEART_RATE, fakeHeartRate } from '../../../dev/fakeHeartTrace';
import { HR_SLICE } from '../../../dev/rowingStates/sliceMoments';
import type { SavedCheckpoint } from '../../../domain/rows/rowRecord';
import { ManualClock } from '../../../domain/session/clock';
import { plannedLengthMs, type SessionPlan } from '../../../domain/session/sessionPlan';
import type { Database } from '../../../services/db/database';
import { readCheckpoint } from '../../../services/db/repositories/checkpointRepository';
import { readRows } from '../../../services/db/repositories/rowRepository';
import {
  readCurrentVoyageId,
  readRoutePosition,
  startVoyage,
} from '../../../services/db/repositories/voyageRepository';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { RowingSession } from '../rowingSession';
import {
  CHECKPOINT_EVERY_MS,
  RETRY_AFTER_MS,
  RowRecorder,
  type RowRecording,
} from '../rowRecorder';
import { MINUTE, SECOND } from '../../../domain/time';

// 2025-12-15 09:00 local time, so the saved day doesn't depend on the machine's time zone.
const WALL_START_MS = new Date(2025, 11, 15, 9, 0, 0).getTime();

const NEW_ROW: RowRecording = {
  kind: 'new',
  row: { kind: 'voyage', sessionIndex: 0 },
  path: 'fourByFour',
  voyageIdFor: (db) => readCurrentVoyageId(db) ?? startVoyage(db, WALL_START_MS),
};

/**
 * A row of `plan` recorded into a fresh database, on a monotonic clock and a wall clock that move
 * together unless a test moves only one.
 */
async function recordedRow({
  plan = SLICE_PLAN,
  recording = NEW_ROW,
  withHeart = false,
  getDatabase,
}: {
  plan?: SessionPlan;
  recording?: RowRecording | ((db: Database) => RowRecording);
  withHeart?: boolean;
  getDatabase?: (db: Database) => Database;
} = {}) {
  const { db } = await openTestDatabase();
  const clock = new ManualClock();
  let wallMs = WALL_START_MS;
  const resolved = typeof recording === 'function' ? recording(db) : recording;
  const session = new RowingSession(
    plan,
    clock,
    withHeart
      ? { feed: fakeHeartRate(plan), maxHeartRate: FAKE_MAX_HEART_RATE, isMaxEstimated: false }
      : null,
    resolved.kind === 'resumed'
      ? { checkpoint: resolved.saved.checkpoint, wallNowMs: WALL_START_MS }
      : null,
  );
  const recorder = new RowRecorder(
    resolved,
    () => (getDatabase ? getDatabase(db) : db),
    () => wallMs,
    clock,
  );
  const observe = () => recorder.observe(session.tick(), session);
  /** Moves both clocks by `ms` in 100 ms ticks, recording each. */
  const row = (ms: number, stepMs = 100) => {
    for (let done = 0; done < ms; done += stepMs) {
      clock.advanceBy(stepMs);
      wallMs += stepMs;
      observe();
    }
  };
  /** Moves only the wall clock, as when the phone's time is corrected. */
  const setWallBy = (ms: number) => {
    wallMs += ms;
  };
  return { db, clock, session, recorder, observe, row, setWallBy, wallNowMs: () => wallMs };
}

describe('recording a row (U8, KTD4)', () => {
  it('saves nothing during Get seated, then a checkpoint as the row starts', async () => {
    const { db, session, observe, row, wallNowMs } = await recordedRow();
    row(5 * SECOND);
    expect(readCheckpoint(db)).toBeNull();
    expect(readCurrentVoyageId(db)).toBeNull();

    session.startNow();
    observe();
    expect(readCheckpoint(db)).toEqual({
      voyageId: readCurrentVoyageId(db),
      row: { kind: 'voyage', sessionIndex: 0 },
      startedAtMs: wallNowMs(),
      checkpoint: expect.objectContaining({ phase: 'rowing', savedAtWallMs: wallNowMs() }),
    });
  });

  it('saves a checkpoint every 10 s while rowing, and at once on a pause', async () => {
    const { db, session, observe, row, wallNowMs } = await recordedRow();
    session.startNow();
    observe();
    const firstSavedAtMs = wallNowMs();

    row(CHECKPOINT_EVERY_MS - 100);
    expect(readCheckpoint(db)?.checkpoint.savedAtWallMs).toBe(firstSavedAtMs);
    row(100);
    expect(readCheckpoint(db)?.checkpoint).toEqual(
      expect.objectContaining({ sessionMs: CHECKPOINT_EVERY_MS, savedAtWallMs: wallNowMs() }),
    );

    row(3 * SECOND);
    session.pause('longPress');
    observe();
    expect(readCheckpoint(db)?.checkpoint).toEqual(
      expect.objectContaining({ phase: 'paused', sessionMs: 13 * SECOND }),
    );
  });

  it('saves a checkpoint at once when asked, as the app goes to the background', async () => {
    const { db, session, recorder, observe, row, wallNowMs } = await recordedRow();
    recorder.saveCheckpointNow(session);
    expect(readCheckpoint(db)).toBeNull();

    session.startNow();
    observe();
    row(4 * SECOND);
    recorder.saveCheckpointNow(session);
    expect(readCheckpoint(db)?.checkpoint.savedAtWallMs).toBe(wallNowMs());
  });

  it('saves the finished row with its samples, moves the ship, and clears the checkpoint', async () => {
    const { db, session, observe, row } = await recordedRow({ plan: HR_SLICE, withHeart: true });
    session.startNow();
    observe();
    row(plannedLengthMs(HR_SLICE) ?? 0, 1000);

    const voyageId = readCurrentVoyageId(db) ?? -1;
    const [saved] = readRows(db, voyageId);
    expect(saved).toEqual(
      expect.objectContaining({
        row: { kind: 'voyage', sessionIndex: 0 },
        path: 'fourByFour',
        day: '2025-12-15',
        plannedMs: 30 * MINUTE,
        rowedMs: 30 * MINUTE,
        outcome: 'completed',
        enjoyment: null,
        distanceMetres: null,
      }),
    );
    expect(saved?.heartRateSamples.length).toBeGreaterThan(25 * 60);
    expect(saved?.heartRateSamples).toEqual(session.heartSamples());
    expect(readRoutePosition(db, voyageId)).toBe(1);
    expect(readCheckpoint(db)).toBeNull();
  });

  it('saves a row ended early as Partly rowed, which leaves the ship where it was', async () => {
    const { db, session, observe, row } = await recordedRow();
    session.startNow();
    observe();
    row(2 * MINUTE);
    session.pause('longPress');
    session.endSession();
    observe();

    const voyageId = readCurrentVoyageId(db) ?? -1;
    expect(readRows(db, voyageId)).toEqual([
      expect.objectContaining({ outcome: 'partlyRowed', rowedMs: 2 * MINUTE }),
    ]);
    expect(readRoutePosition(db, voyageId)).toBe(0);
    expect(readCheckpoint(db)).toBeNull();
  });

  it("saves whole milliseconds, though the phone's clock counts fractions of one", async () => {
    const { db, session, observe, row } = await recordedRow({ plan: HR_SLICE, withHeart: true });
    session.startNow();
    observe();
    row(5_000.7, 1_000.14);
    session.pause('longPress');
    session.endSession();
    observe();

    const [saved] = readRows(db, readCurrentVoyageId(db) ?? -1);
    expect(Number.isInteger(saved?.rowedMs)).toBe(true);
    expect(Number.isInteger(saved?.startedAtMs)).toBe(true);
    expect(saved?.heartRateSamples.length).toBeGreaterThan(0);
    expect(saved?.heartRateSamples.every((sample) => Number.isInteger(sample.atMs))).toBe(true);
  });

  it('saves a resumed row into its own voyage, under its first start time', async () => {
    const earlierStartMs = WALL_START_MS - 5 * MINUTE;
    const resumedAt = (db: Database): RowRecording => {
      startVoyage(db, earlierStartMs - MINUTE);
      const voyageId = readCurrentVoyageId(db) ?? -1;
      startVoyage(db, earlierStartMs); // a later voyage, which the resumed row must not move to
      const saved: SavedCheckpoint = {
        voyageId,
        row: { kind: 'voyage', sessionIndex: 4 },
        startedAtMs: earlierStartMs,
        checkpoint: {
          version: 1,
          phase: 'paused',
          pauseReason: 'longPress',
          sessionMs: 29 * MINUTE,
          emittedThroughMs: 27 * MINUTE,
          savedAtWallMs: WALL_START_MS - MINUTE,
        },
      };
      return { kind: 'resumed', saved, path: 'fourByFour' };
    };
    const { db, session, observe, row } = await recordedRow({ recording: resumedAt });
    session.resume();
    observe();
    row(MINUTE);

    expect(readRows(db, 1)).toEqual([
      expect.objectContaining({
        row: { kind: 'voyage', sessionIndex: 4 },
        startedAtMs: earlierStartMs,
        outcome: 'completed',
      }),
    ]);
    expect(readRows(db, 2)).toEqual([]);
    expect(readCheckpoint(db)).toBeNull();
  });

  it('saves a row that started and ended while the app was away, dated from its start', async () => {
    const { db, observe, row, wallNowMs } = await recordedRow();
    const getSeatedMs = SLICE_PLAN.getSeatedHoldMs;
    const lengthMs = plannedLengthMs(SLICE_PLAN) ?? 0;
    // No tick runs while away: the clocks jump, and the first tick back finds the row over.
    row(getSeatedMs + lengthMs + 5 * SECOND, getSeatedMs + lengthMs + 5 * SECOND);
    expect(observe()).toBe('nothing');

    const voyageId = readCurrentVoyageId(db) ?? -1;
    expect(readRows(db, voyageId)).toEqual([
      expect.objectContaining({
        outcome: 'completed',
        startedAtMs: wallNowMs() - lengthMs - 5 * SECOND,
      }),
    ]);
  });

  it('keeps saving every 10 s when the wall clock is set back', async () => {
    const { db, session, observe, row, setWallBy } = await recordedRow();
    session.startNow();
    observe();
    setWallBy(-60 * SECOND);
    row(CHECKPOINT_EVERY_MS);
    expect(readCheckpoint(db)?.checkpoint.sessionMs).toBe(CHECKPOINT_EVERY_MS);
  });

  it('throws when a save fails, and tries again a second later, not at the next 10 s', async () => {
    let isBroken = true;
    const { db, session, observe, row } = await recordedRow({
      getDatabase: (db) => {
        if (isBroken) throw new Error('disk I/O error');
        return db;
      },
    });
    session.startNow();
    expect(observe).toThrow('disk I/O error');

    isBroken = false;
    row(RETRY_AFTER_MS - 100);
    expect(readCheckpoint(db)).toBeNull();
    row(100);
    expect(readCheckpoint(db)?.checkpoint.phase).toBe('rowing');
  });

  it('tries a failed pause save again, so a kill while paused never resumes as rowing', async () => {
    let isBroken = false;
    const { db, session, observe, row } = await recordedRow({
      getDatabase: (db) => {
        if (isBroken) throw new Error('database is locked');
        return db;
      },
    });
    session.startNow();
    observe();
    row(3 * SECOND);
    isBroken = true;
    session.pause('longPress');
    expect(observe).toThrow('database is locked');

    isBroken = false;
    row(RETRY_AFTER_MS);
    expect(readCheckpoint(db)?.checkpoint).toEqual(
      expect.objectContaining({ phase: 'paused', sessionMs: 3 * SECOND }),
    );
  });

  it('tries a failed save of the finished row again until it lands, as completed', async () => {
    let isBroken = false;
    const { db, session, observe, row } = await recordedRow({
      getDatabase: (db) => {
        if (isBroken) throw new Error('disk I/O error');
        return db;
      },
    });
    session.startNow();
    observe();
    row((plannedLengthMs(SLICE_PLAN) ?? 0) - 100);
    isBroken = true;
    expect(() => row(100)).toThrow('disk I/O error');
    expect(readCheckpoint(db)).not.toBeNull();

    isBroken = false;
    row(RETRY_AFTER_MS);
    const voyageId = readCurrentVoyageId(db) ?? -1;
    expect(readRows(db, voyageId)).toEqual([expect.objectContaining({ outcome: 'completed' })]);
    expect(readCheckpoint(db)).toBeNull();
    expect(readRoutePosition(db, voyageId)).toBe(1);
  });
});
