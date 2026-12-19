/** What paused the row: the rower's long press, or iOS taking the audio (a call, Siri). */
export type PauseReason = 'longPress' | 'interruption';

/** Whether a value read back from storage is a pause reason. */
export function isPauseReason(value: unknown): value is PauseReason {
  return value === 'longPress' || value === 'interruption';
}
