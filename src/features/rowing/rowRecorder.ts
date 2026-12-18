import type { RowingPath } from '../../domain/profile/profile';
import { localDayOf } from '../../domain/rows/localDay';
import type { RowIdentity, SavedCheckpoint } from '../../domain/rows/rowRecord';
import type { MonotonicClock } from '../../domain/session/clock';
import type { SessionPhase } from '../../domain/session/sessionMachine';
import type { SessionSummary } from '../../domain/session/summary';
import type { Database } from '../../services/db/database';
import { saveCheckpoint } from '../../services/db/repositories/checkpointRepository';
import { saveRow } from '../../services/db/repositories/rowRepository';
import type { RowingSession, RowingView } from './rowingSession';

/**
 * Where a row is saved: a new row, by which row it is and the voyage it goes into, asked for at its
 * first save; or a killed row picked up again, which keeps its checkpoint's voyage and start.
 */
export type RowRecording =
  | {
      readonly kind: 'new';
      readonly row: RowIdentity;
      readonly path: RowingPath;
      readonly voyageIdFor: (db: Database) => number;
    }
  | { readonly kind: 'resumed'; readonly saved: SavedCheckpoint; readonly path: RowingPath };

/** How often a row in progress is saved (KTD4). */
export const CHECKPOINT_EVERY_MS = 10_000;

/** How soon a failed save is tried again: a pause, or the finished row, can't wait 10 s. */
export const RETRY_AFTER_MS = 1_000;

/** What a call did: wrote to the database, or had nothing due. A failed write throws instead. */
export type SaveResult = 'saved' | 'nothing';

/**
 * Saves one row as it goes (U8): from the end of Get seated, a checkpoint every 10 s and at each
 * pause and resume, then the finished row, which clears its checkpoint. Each method throws if its
 * save fails; the row carries on, and the save is tried again a second later until it lands. Its
 * timing follows the monotonic clock, so a wall clock set back can't stall it; the wall clock only
 * dates what it saves.
 */
export class RowRecorder {
  private readonly row: RowIdentity;
  private readonly voyageIdFor: (db: Database) => number;
  private voyageId: number | null = null;
  private startedAtMs: number | null;
  private lastSavedAtMs = -Infinity;
  private savedPhase: SessionPhase | null = null;
  // Set when a write fails, so only a failed save holds the next one back.
  private retryAtMs = -Infinity;
  private isFinishedRowSaved = false;

  constructor(
    private readonly recording: RowRecording,
    private readonly getDatabase: () => Database,
    private readonly wallNowMs: () => number,
    private readonly clock: MonotonicClock,
  ) {
    if (recording.kind === 'new') {
      this.row = recording.row;
      this.voyageIdFor = recording.voyageIdFor;
      this.startedAtMs = null;
    } else {
      const { saved } = recording;
      this.row = saved.row;
      this.voyageIdFor = () => saved.voyageId;
      this.startedAtMs = saved.startedAtMs;
    }
  }

  /** Whether the finished row has been saved; until then, leaving its end card loses it. */
  get isRowSaved(): boolean {
    return this.isFinishedRowSaved;
  }

  /** Takes each tick's view: saves a checkpoint when one is due, or the row once it has ended. */
  observe(view: RowingView, session: RowingSession): SaveResult {
    if (this.isFinishedRowSaved) return 'nothing';
    const nowMs = this.clock.nowMs();
    if (nowMs < this.retryAtMs) return 'nothing';
    this.noteStart(session);
    const { summary } = view;
    if (summary !== null) {
      this.attempt(nowMs, () => this.saveRow(summary, session));
      this.isFinishedRowSaved = true;
      return 'saved';
    }
    if (view.phase !== 'rowing' && view.phase !== 'paused') return 'nothing';
    if (view.phase === this.savedPhase && nowMs - this.lastSavedAtMs < CHECKPOINT_EVERY_MS) {
      return 'nothing';
    }
    return this.saveCheckpoint(session, nowMs);
  }

  /** Saves a checkpoint now, as the app goes to the background, where iOS may end it. */
  saveCheckpointNow(session: RowingSession): SaveResult {
    if (this.isFinishedRowSaved) return 'nothing';
    this.noteStart(session);
    return this.saveCheckpoint(session, this.clock.nowMs());
  }

  /** Dates the row's start once it has one, even if it started and ended while the app was away. */
  private noteStart(session: RowingSession): void {
    if (this.startedAtMs !== null) return;
    const startedAtMs = session.startedAtWallMs(this.wallNowMs());
    // The phone's monotonic clock counts fractions of a millisecond; rows are saved in whole ones.
    if (startedAtMs !== null) this.startedAtMs = Math.round(startedAtMs);
  }

  private saveCheckpoint(session: RowingSession, nowMs: number): SaveResult {
    const checkpoint = session.checkpoint(this.wallNowMs());
    if (checkpoint === null || this.startedAtMs === null) return 'nothing';
    const startedAtMs = this.startedAtMs;
    this.attempt(nowMs, () => {
      const db = this.getDatabase();
      saveCheckpoint(db, this.voyageIdOf(db), { row: this.row, startedAtMs, checkpoint });
    });
    this.lastSavedAtMs = nowMs;
    this.savedPhase = checkpoint.phase;
    return 'saved';
  }

  /** Runs one write; if it throws, the next is held back a second and the error goes on up. */
  private attempt(nowMs: number, write: () => void): void {
    try {
      write();
    } catch (error) {
      this.retryAtMs = nowMs + RETRY_AFTER_MS;
      throw error;
    }
    this.retryAtMs = -Infinity;
  }

  private saveRow(summary: SessionSummary, session: RowingSession): void {
    if (this.startedAtMs === null) {
      throw new Error('The row ended before it started, so there is nothing to save');
    }
    const db = this.getDatabase();
    saveRow(db, this.voyageIdOf(db), {
      row: this.row,
      path: this.recording.path,
      startedAtMs: this.startedAtMs,
      day: localDayOf(this.startedAtMs),
      plannedMs: summary.plannedMs,
      rowedMs: Math.round(summary.rowedMs),
      outcome: summary.outcome,
      enjoyment: null,
      distanceMetres: null,
      heartRateSamples: session
        .heartSamples()
        .map((sample) => ({ atMs: Math.round(sample.atMs), bpm: sample.bpm })),
    });
  }

  private voyageIdOf(db: Database): number {
    this.voyageId ??= this.voyageIdFor(db);
    return this.voyageId;
  }
}
