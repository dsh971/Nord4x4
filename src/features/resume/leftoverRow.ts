import { describeError } from '../../domain/errors/describeError';
import { MINUTE } from '../../domain/time';
import type { RowingPath } from '../../domain/profile/profile';
import { localDayOf } from '../../domain/rows/localDay';
import type { SavedCheckpoint } from '../../domain/rows/rowRecord';
import {
  checkpointMisfit,
  pickUpOutcome,
  type CheckpointMisfit,
} from '../../domain/session/sessionMachine';
import { plannedLengthMs, type SessionPlan } from '../../domain/session/sessionPlan';
import type { Database } from '../../services/db/database';
import {
  readCheckpoint,
  UnreadableCheckpointError,
} from '../../services/db/repositories/checkpointRepository';
import { saveRow } from '../../services/db/repositories/rowRepository';
import { formatClock } from '../rowing/gaugeModel';

/**
 * What a killed app left: nothing; a row to offer; a row its plan can't pick up, which can still be
 * saved as Partly rowed; a checkpoint that can't be read; or a database that failed to say. Only the
 * last never offers Discard, since the row may still be there once the database answers. A row
 * carries the planned length it would be saved with: its plan's, or none for a misfit, which wasn't
 * that plan's row.
 */
export type Leftover =
  | { readonly kind: 'none' }
  | { readonly kind: 'row'; readonly saved: SavedCheckpoint; readonly plannedMs: number | null }
  | {
      readonly kind: 'misfit';
      readonly saved: SavedCheckpoint;
      readonly misfit: CheckpointMisfit;
      readonly plannedMs: null;
    }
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
  return misfit === null
    ? { kind: 'row', saved, plannedMs: plannedLengthMs(plan) }
    : { kind: 'misfit', saved, misfit, plannedMs: null };
}

/** Why a leftover row can't be picked up, as a sentence for the rower. */
export function describeMisfit(misfit: CheckpointMisfit): string {
  return misfit.kind === 'beforeStart'
    ? 'It was saved before the row started.'
    : `It runs past the end of its row: ${formatClock(misfit.atMs, 'down')} of ${formatClock(misfit.lengthMs)}.`;
}

/**
 * Saves a killed row as Partly rowed (U8, R54): the time rowed up to its last checkpoint, with the
 * planned length `readLeftover` gave it, and no heart-rate samples, since those aren't checkpointed.
 * Saving it clears the checkpoint.
 */
export function saveLeftoverAsPartlyRowed(
  db: Database,
  leftover: Extract<Leftover, { kind: 'row' | 'misfit' }>,
  row: { readonly path: RowingPath },
): void {
  const { saved } = leftover;
  saveRow(db, saved.voyageId, {
    row: saved.row,
    path: row.path,
    startedAtMs: saved.startedAtMs,
    day: localDayOf(saved.startedAtMs),
    plannedMs: leftover.plannedMs,
    rowedMs: Math.max(0, Math.round(saved.checkpoint.sessionMs)),
    outcome: 'partlyRowed',
    enjoyment: null,
    distanceMetres: null,
    heartRateSamples: [],
  });
}

/** How long ago something happened, for the rower: "less than a minute", "5 min", "1 h 5 min", "2 days". */
export function describeTimeAgo(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / MINUTE);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return days === 1 ? '1 day' : `${days} days`;
  }
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * What the card says about a row a killed app left (R1), at wall time `wallNowMs`. Whether Pick up
 * ends the row comes from `pickUpOutcome`, the restore's own rule, so the card can't promise otherwise.
 */
export function describeLeftoverRow(
  leftover: Extract<Leftover, { kind: 'row' }>,
  plan: SessionPlan,
  wallNowMs: number,
): string {
  const { checkpoint } = leftover.saved;
  const at = savedTime(leftover.saved);
  const ending = `Ending it saves ${at}.`;
  if (checkpoint.phase === 'paused') {
    return `Paused at ${at}. Picking it up brings it back paused there. ${ending}`;
  }
  const ago = describeTimeAgo(wallNowMs - checkpoint.savedAtWallMs);
  const lengthMs = plannedLengthMs(plan);
  const pickingUp =
    lengthMs !== null && pickUpOutcome(plan, checkpoint, wallNowMs).endsAtOnce
      ? `Picking it up counts the time since as rowed, so it ends as rowed to the end (${formatClock(lengthMs)}).`
      : 'Picking it up counts the time since as rowed.';
  return `${at} rowed as of its last save, ${ago} ago. ${pickingUp} ${ending}`;
}

/**
 * The next wall time at which the card's words for `leftover` change, or null if they never will:
 * the next whole minute of "ago", or the moment picking up starts to end the row, whichever is first.
 */
export function nextLeftoverRowChangeWallMs(
  leftover: Extract<Leftover, { kind: 'row' }>,
  plan: SessionPlan,
  wallNowMs: number,
): number | null {
  const { checkpoint } = leftover.saved;
  if (checkpoint.phase === 'paused') return null;
  const minutesAgo = Math.floor(Math.max(0, wallNowMs - checkpoint.savedAtWallMs) / MINUTE);
  const nextMinute = checkpoint.savedAtWallMs + (minutesAgo + 1) * MINUTE;
  const lengthMs = plannedLengthMs(plan);
  if (lengthMs === null || pickUpOutcome(plan, checkpoint, wallNowMs).endsAtOnce) return nextMinute;
  const endsFromWallMs = checkpoint.savedAtWallMs + (lengthMs - checkpoint.sessionMs);
  return Math.min(nextMinute, endsFromWallMs);
}

/** What the card says about a row that can't be picked up: how far it got, and why not. */
export function describeMisfitRow(leftover: Extract<Leftover, { kind: 'misfit' }>): string {
  const at = savedTime(leftover.saved);
  return `${at} rowed, as of its last save. ${describeMisfit(leftover.misfit)} Ending it saves ${at}.`;
}

function savedTime(saved: SavedCheckpoint): string {
  return formatClock(Math.max(0, saved.checkpoint.sessionMs), 'down');
}
