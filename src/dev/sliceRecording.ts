import { SLICE_SESSION_INDEX } from '../content/slicePlan';
import type { RowingPath } from '../domain/profile/profile';
import type { SavedCheckpoint } from '../domain/rows/rowRecord';
import type { Database } from '../services/db/database';
import { readCurrentVoyageId, startVoyage } from '../services/db/repositories/voyageRepository';
import type { RowRecording } from '../features/rowing/rowRecorder';

/**
 * Until onboarding (U13) starts the rower's voyage, the slice saves its rows as its own session of a
 * dev voyage on the 4x4 path (M2a′): week 3's hard session. Throwaway data, in dev builds only.
 */
export const SLICE_PATH: RowingPath = 'fourByFour';

/** The voyage the slice saves into: the current one, or a new one at its first save. */
export function sliceVoyageId(db: Database, wallNowMs: number): number {
  return readCurrentVoyageId(db) ?? startVoyage(db, wallNowMs);
}

/** How a new row of the slice is saved. */
export const NEW_SLICE_ROW: RowRecording = {
  kind: 'new',
  row: { kind: 'voyage', sessionIndex: SLICE_SESSION_INDEX },
  path: SLICE_PATH,
  voyageIdFor: (db) => sliceVoyageId(db, Date.now()),
};

/** How a killed row of the slice, picked up again, is saved. */
export function resumedSliceRow(saved: SavedCheckpoint): RowRecording {
  return { kind: 'resumed', saved, path: SLICE_PATH };
}
