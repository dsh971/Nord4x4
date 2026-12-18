import { and, eq } from 'drizzle-orm';

import { describeError } from '../../../domain/errors/describeError';
import type { RowCheckpoint, SavedCheckpoint } from '../../../domain/rows/rowRecord';
import { parseCheckpoint } from '../../../domain/session/checkpoint';
import type { Database } from '../database';
import { checkpoint } from '../schema';
import { readIdentity, toIdentityColumns } from './rowIdentity';

const CHECKPOINT_ID = 1;

/** A stored checkpoint that can't be read back; any other error is the database's own. */
export class UnreadableCheckpointError extends Error {
  override name = 'UnreadableCheckpointError';
}

/** Saves the unfinished row's checkpoint, replacing the last one (KTD4: every 10 s). */
export function saveCheckpoint(db: Database, voyageId: number, saved: RowCheckpoint): void {
  const values = {
    voyageId,
    ...toIdentityColumns(saved.row),
    startedAtMs: saved.startedAtMs,
    checkpointJson: JSON.stringify(saved.checkpoint),
  };
  db.insert(checkpoint)
    .values({ id: CHECKPOINT_ID, ...values })
    .onConflictDoUpdate({ target: checkpoint.id, set: values })
    .run();
}

/**
 * The checkpoint a killed app left behind, or null if the last row ended normally. Throws if the
 * stored one can't be read, so a resume never starts from a guess.
 */
export function readCheckpoint(db: Database): SavedCheckpoint | null {
  const stored = db.select().from(checkpoint).where(eq(checkpoint.id, CHECKPOINT_ID)).get();
  if (stored === undefined) return null;
  try {
    return {
      voyageId: stored.voyageId,
      row: readIdentity(stored, 'the checkpoint'),
      startedAtMs: stored.startedAtMs,
      checkpoint: parseCheckpoint(parseJson(stored.checkpointJson)),
    };
  } catch (error) {
    throw new UnreadableCheckpointError(describeError(error));
  }
}

/** Clears the checkpoint, when its row is abandoned rather than saved. */
export function clearCheckpoint(db: Database): void {
  db.delete(checkpoint).where(eq(checkpoint.id, CHECKPOINT_ID)).run();
}

/** Clears the checkpoint only if it belongs to this row, the one that started then on this voyage. */
export function clearCheckpointOfRow(db: Database, voyageId: number, startedAtMs: number): void {
  db.delete(checkpoint)
    .where(and(eq(checkpoint.voyageId, voyageId), eq(checkpoint.startedAtMs, startedAtMs)))
    .run();
}

function parseJson(stored: string): unknown {
  try {
    return JSON.parse(stored);
  } catch (error) {
    throw new Error(`The checkpoint isn't JSON: ${String(error)}`);
  }
}
