import type { CasualEffort, CasualLength, RowingPath } from '../profile/profile';
import type { SessionCheckpoint } from '../session/checkpoint';
import type { RowOutcome } from '../session/outcome';
import type { LocalDay } from './localDay';

/** The kinds of row: a voyage session, a casual row, or Row freely. */
export const ROW_KINDS = ['voyage', 'casual', 'free'] as const;

/** Which row this was: a voyage session by its place in the plan, a casual row, or Row freely. */
export type RowIdentity =
  | { readonly kind: 'voyage'; readonly sessionIndex: number }
  | { readonly kind: 'casual'; readonly effort: CasualEffort; readonly length: CasualLength }
  | { readonly kind: 'free' };

/** The 1–5 enjoyment rating (R53). */
export const ENJOYMENT_RATINGS = [1, 2, 3, 4, 5] as const;
export type EnjoymentRating = (typeof ENJOYMENT_RATINGS)[number];

/** One heart-rate reading, by time into the row. */
export type HeartRateSample = { readonly atMs: number; readonly bpm: number };

/** A finished row as saved, with everything "Export my rows" needs (R63). */
export type RowRecord = {
  readonly row: RowIdentity;
  readonly path: RowingPath;
  /** Wall-clock ms when the row started. */
  readonly startedAtMs: number;
  /** The device's local calendar day the row started on, `YYYY-MM-DD` (R62). */
  readonly day: LocalDay;
  /**
   * Null when the row had no planned length: Row freely, or a row a killed app left that didn't fit
   * its plan (U8), so its length isn't known.
   */
  readonly plannedMs: number | null;
  readonly rowedMs: number;
  readonly outcome: RowOutcome;
  /** The 1–5 enjoyment rating, or null if skipped (R53). */
  readonly enjoyment: EnjoymentRating | null;
  /** The distance typed in from the monitor, in metres, or null (R45). */
  readonly distanceMetres: number | null;
  readonly heartRateSamples: readonly HeartRateSample[];
};

/** A saved row, with the id the database gave it. */
export type SavedRow = RowRecord & { readonly id: number };

/**
 * An unfinished row's checkpoint, the row it belongs to and when that row started, so a relaunch can
 * resume it and save it as the same row: a row is known by its voyage and start time.
 */
export type RowCheckpoint = {
  readonly row: RowIdentity;
  /** Wall-clock ms when the row started; the saved row's `startedAtMs`. */
  readonly startedAtMs: number;
  readonly checkpoint: SessionCheckpoint;
};

/** A stored checkpoint, with the voyage its row is saved to. */
export type SavedCheckpoint = RowCheckpoint & { readonly voyageId: number };
