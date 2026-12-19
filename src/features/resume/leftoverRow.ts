import { describeError } from '../../domain/errors/describeError';
import type { RowingPath } from '../../domain/profile/profile';
import { localDayOf } from '../../domain/rows/localDay';
import type { SavedCheckpoint } from '../../domain/rows/rowRecord';
import { checkpointMisfit } from '../../domain/session/sessionMachine';
import { plannedLengthMs, type SessionPlan } from '../../domain/session/sessionPlan';
import type { Database } from '../../services/db/database';
import {
  readCheckpoint,
  UnreadableCheckpointError,
} from '../../services/db/repositories/checkpointRepository';
import { saveRow } from '../../services/db/repositories/rowRepository';

/**
 * What a killed app left: nothing; a row to offer; a row its plan can't pick up, which can still be
 * saved as Partly rowed; a checkpoint that can't be read; or a database that failed to say. Only the
 * last never offers Discard, since the row may still be there once the database answers.
 */
export type Leftover =
  | { readonly kind: 'none' }
  | { readonly kind: 'row'; readonly saved: SavedCheckpoint }
  | { readonly kind: 'misfit'; readonly saved: SavedCheckpoint; readonly message: string }
  | { readonly kind: 'unreadable'; readonly message: string }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * Reads the checkpoint a killed app left of a row of `plan`. One that can't be read, or that `plan`
 * can't be picked up from, is reported rather than passed over; a database error is kept apart from
 * those, since the row may still be there once the database answers.
 */
export function readLeftover(db: Database, plan: SessionPlan): Leftover {
  let saved: SavedCheckpoint | null;
  try {
    saved = readCheckpoint(db);
  } catch (error) {
    return error instanceof UnreadableCheckpointError
      ? { kind: 'unreadable', message: error.message }
      : { kind: 'failed', message: describeError(error) };
  }
  if (saved === null) return { kind: 'none' };
  const misfit = checkpointMisfit(plan, saved.checkpoint);
  return misfit === null ? { kind: 'row', saved } : { kind: 'misfit', saved, message: misfit };
}

/**
 * Saves a killed row as Partly rowed (U8, R54): the time rowed up to its last checkpoint, with no
 * heart-rate samples, since those aren't checkpointed. A row that doesn't fit `plan` keeps no planned
 * length, since it wasn't that plan's. Saving it clears the checkpoint.
 */
export function saveLeftoverAsPartlyRowed(
  db: Database,
  leftover: Extract<Leftover, { kind: 'row' | 'misfit' }>,
  row: { readonly path: RowingPath; readonly plan: SessionPlan },
): void {
  const { saved } = leftover;
  saveRow(db, saved.voyageId, {
    row: saved.row,
    path: row.path,
    startedAtMs: saved.startedAtMs,
    day: localDayOf(saved.startedAtMs),
    plannedMs: leftover.kind === 'row' ? plannedLengthMs(row.plan) : null,
    rowedMs: Math.max(0, Math.round(saved.checkpoint.sessionMs)),
    outcome: 'partlyRowed',
    enjoyment: null,
    distanceMetres: null,
    heartRateSamples: [],
  });
}
