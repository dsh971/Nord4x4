import { isPauseReason, PAUSE_REASONS, type PauseReason } from './pauseReason';

/**
 * A rowing session's state as saved every 10 s (KTD4), so a killed app can pick the row up again.
 * Times are on the session's timeline, except `savedAtWallMs`, which is wall-clock time: the
 * monotonic clock restarts from a new zero in a new process, so only the wall clock can say how
 * long the app was gone.
 */
export type SessionCheckpoint = {
  readonly version: 1;
  readonly sessionMs: number;
  /** The latest event time already emitted, so a restore doesn't emit it again. */
  readonly emittedThroughMs: number;
  readonly savedAtWallMs: number;
} & (
  { readonly phase: 'rowing' } | { readonly phase: 'paused'; readonly pauseReason: PauseReason }
);

/** Reads a checkpoint back from storage; throws if the value isn't a version-1 checkpoint. */
export function parseCheckpoint(value: unknown): SessionCheckpoint {
  if (typeof value !== 'object' || value === null) {
    throw new Error(`A session checkpoint must be an object; got ${JSON.stringify(value)}`);
  }
  const fields = value as Record<string, unknown>;
  if (fields.version !== 1) {
    throw new Error(`Unsupported checkpoint version: ${JSON.stringify(fields.version)}`);
  }
  const phase = fields.phase;
  if (phase !== 'rowing' && phase !== 'paused') {
    throw new Error(
      `A checkpoint phase must be "rowing" or "paused"; got ${JSON.stringify(phase)}`,
    );
  }
  const times = {
    sessionMs: readFiniteNumber(fields, 'sessionMs'),
    emittedThroughMs: readFiniteNumber(fields, 'emittedThroughMs'),
    savedAtWallMs: readFiniteNumber(fields, 'savedAtWallMs'),
  };
  if (phase === 'rowing') {
    return { version: 1, phase, ...times };
  }
  // Checkpoints saved before the reason was kept are dev-only; a guessed reason would show the wrong pause sheet.
  if (!isPauseReason(fields.pauseReason)) {
    throw new Error(
      `A paused checkpoint's pauseReason must be one of ${PAUSE_REASONS.map((reason) => JSON.stringify(reason)).join(', ')}; got ${JSON.stringify(fields.pauseReason)}`,
    );
  }
  return { version: 1, phase, pauseReason: fields.pauseReason, ...times };
}

function readFiniteNumber(fields: Record<string, unknown>, name: string): number {
  const value = fields[name];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Checkpoint ${name} must be a finite number; got ${JSON.stringify(value)}`);
  }
  return value;
}
