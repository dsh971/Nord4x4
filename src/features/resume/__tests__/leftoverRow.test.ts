import { SLICE_PLAN } from '../../../content/slicePlan';
import type { SavedCheckpoint } from '../../../domain/rows/rowRecord';
import { plannedLengthMs } from '../../../domain/session/sessionPlan';
import type { Database } from '../../../services/db/database';
import {
  readCheckpoint,
  saveCheckpoint,
} from '../../../services/db/repositories/checkpointRepository';
import { readRows } from '../../../services/db/repositories/rowRepository';
import { readRoutePosition, startVoyage } from '../../../services/db/repositories/voyageRepository';
import { checkpoint } from '../../../services/db/schema';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { describeMisfit, readLeftover, saveLeftoverAsPartlyRowed } from '../leftoverRow';
import { MINUTE, SECOND } from '../../../domain/time';

const STARTED_AT_MS = new Date(2025, 11, 15, 7, 30).getTime();

async function withLeftover(): Promise<{
  db: Database;
  connection: Awaited<ReturnType<typeof openTestDatabase>>['connection'];
  saved: SavedCheckpoint;
}> {
  const { db, connection } = await openTestDatabase();
  const voyageId = startVoyage(db, STARTED_AT_MS - 7 * 24 * 60 * MINUTE);
  const row = {
    row: { kind: 'voyage', sessionIndex: 2 },
    startedAtMs: STARTED_AT_MS,
    checkpoint: {
      version: 1,
      phase: 'rowing',
      sessionMs: 12 * MINUTE + 0.4,
      emittedThroughMs: 12 * MINUTE,
      savedAtWallMs: STARTED_AT_MS + 12 * MINUTE,
    },
  } as const;
  saveCheckpoint(db, voyageId, row);
  return { db, connection, saved: { ...row, voyageId } };
}

describe('a row a killed app left (U8)', () => {
  it('finds none, then the row with its checkpoint', async () => {
    const { db } = await openTestDatabase();
    expect(readLeftover(db, SLICE_PLAN)).toEqual({ kind: 'none' });

    const left = await withLeftover();
    expect(readLeftover(left.db, SLICE_PLAN)).toEqual({
      kind: 'row',
      saved: left.saved,
      plannedMs: plannedLengthMs(SLICE_PLAN),
    });
  });

  it("reports a checkpoint it can't read, rather than passing it over", async () => {
    const { db } = await withLeftover();
    db.update(checkpoint).set({ checkpointJson: '{"version":2}' }).run();

    expect(readLeftover(db, SLICE_PLAN)).toEqual({
      kind: 'unreadable',
      message: 'Unsupported checkpoint version: 2',
    });
  });

  it('reports a paused checkpoint saved without its pause reason as unreadable, so it can be discarded', async () => {
    const { db } = await withLeftover();
    const beforeReasons = JSON.stringify({
      version: 1,
      phase: 'paused',
      sessionMs: 12 * MINUTE,
      emittedThroughMs: 12 * MINUTE,
      savedAtWallMs: STARTED_AT_MS + 12 * MINUTE,
    });
    db.update(checkpoint).set({ checkpointJson: beforeReasons }).run();

    expect(readLeftover(db, SLICE_PLAN)).toEqual({
      kind: 'unreadable',
      message: expect.stringMatching(/pauseReason must be/),
    });
  });

  it("keeps a checkpoint past the end of its plan, which can't be picked up but still reads", async () => {
    const { db } = await withLeftover();
    const lengthMs = plannedLengthMs(SLICE_PLAN) ?? 0;
    const past = JSON.stringify({
      version: 1,
      phase: 'rowing',
      sessionMs: lengthMs + 1,
      emittedThroughMs: 0,
      savedAtWallMs: STARTED_AT_MS,
    });
    db.update(checkpoint).set({ checkpointJson: past }).run();

    expect(readLeftover(db, SLICE_PLAN)).toEqual({
      kind: 'misfit',
      saved: expect.objectContaining({
        checkpoint: expect.objectContaining({ sessionMs: lengthMs + 1 }),
      }),
      misfit: { kind: 'pastEnd', atMs: lengthMs + 1, lengthMs },
      plannedMs: null,
    });
  });

  it("saves a checkpoint past the end of its plan as Partly rowed with no planned length, since it isn't that plan's", async () => {
    const { db, saved } = await withLeftover();
    const lengthMs = plannedLengthMs(SLICE_PLAN) ?? 0;
    db.update(checkpoint)
      .set({
        checkpointJson: JSON.stringify({
          version: 1,
          phase: 'rowing',
          sessionMs: lengthMs + MINUTE,
          emittedThroughMs: 0,
          savedAtWallMs: STARTED_AT_MS,
        }),
      })
      .run();
    const leftover = readLeftover(db, SLICE_PLAN);
    if (leftover.kind !== 'misfit') throw new Error(`Expected a misfit, got ${leftover.kind}`);

    saveLeftoverAsPartlyRowed(db, leftover, { path: 'fourByFour' });

    expect(readRows(db, saved.voyageId)).toEqual([
      expect.objectContaining({ plannedMs: null, rowedMs: lengthMs + MINUTE }),
    ]);
  });

  it('says a checkpoint from before the row started was saved before it, not against a length', async () => {
    const { db } = await withLeftover();
    db.update(checkpoint)
      .set({
        checkpointJson: JSON.stringify({
          version: 1,
          phase: 'rowing',
          sessionMs: -SECOND,
          emittedThroughMs: 0,
          savedAtWallMs: STARTED_AT_MS,
        }),
      })
      .run();

    expect(readLeftover(db, SLICE_PLAN)).toEqual(
      expect.objectContaining({
        kind: 'misfit',
        misfit: { kind: 'beforeStart' },
      }),
    );
  });

  it("keeps a database error apart from a checkpoint it can't read, so it is never discarded", async () => {
    const { db, connection } = await withLeftover();
    connection.exec('DROP TABLE checkpoint');

    expect(readLeftover(db, SLICE_PLAN)).toEqual({
      kind: 'failed',
      message: expect.stringContaining('no such table'),
    });
  });

  it('saves it as Partly rowed up to its checkpoint, clears it, and leaves the ship', async () => {
    const { db, saved } = await withLeftover();
    const leftover = readLeftover(db, SLICE_PLAN);
    if (leftover.kind !== 'row') throw new Error(`Expected a row, got ${leftover.kind}`);
    saveLeftoverAsPartlyRowed(db, leftover, { path: 'fourByFour' });

    expect(readRows(db, saved.voyageId)).toEqual([
      expect.objectContaining({
        row: { kind: 'voyage', sessionIndex: 2 },
        startedAtMs: STARTED_AT_MS,
        day: '2025-12-15',
        plannedMs: plannedLengthMs(SLICE_PLAN),
        rowedMs: 12 * MINUTE,
        outcome: 'partlyRowed',
        heartRateSamples: [],
      }),
    ]);
    expect(readRoutePosition(db, saved.voyageId)).toBe(0);
    expect(readCheckpoint(db)).toBeNull();
  });
});

describe('describeMisfit', () => {
  it('says how far past its end a row ran, in minutes and seconds', () => {
    expect(
      describeMisfit({ kind: 'pastEnd', atMs: 31 * MINUTE + 30 * SECOND, lengthMs: 30 * MINUTE }),
    ).toBe('It runs past the end of its row: 31:30 of 30:00.');
  });

  it('says a checkpoint from before the start was saved before the row started', () => {
    expect(describeMisfit({ kind: 'beforeStart' })).toBe('It was saved before the row started.');
  });
});
