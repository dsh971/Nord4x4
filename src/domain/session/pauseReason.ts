/** What can pause a row: the rower's long press, or iOS taking the audio (a call, Siri). */
export const PAUSE_REASONS = ['longPress', 'interruption'] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

/** Whether a value read back from storage is a pause reason. */
export function isPauseReason(value: unknown): value is PauseReason {
  return PAUSE_REASONS.some((reason) => reason === value);
}
