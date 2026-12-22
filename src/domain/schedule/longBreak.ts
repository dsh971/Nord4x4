/** The two ways to resume after a long break (R60). */
export type ResumeChoice = 'pickUp' | 'easeBackIn';

/** What a gap without a completed row calls for (R60). */
export type LongBreak =
  | { readonly kind: 'none' }
  | { readonly kind: 'ask'; readonly gapDays: number; readonly defaultChoice: ResumeChoice }
  | { readonly kind: 'rewind'; readonly gapDays: number };

/** Days without a completed row before home asks how to resume, and before the plan rewinds. */
export const ASK_FROM_DAYS = 7;
export const EASE_BACK_IN_DEFAULT_FROM_DAYS = 14;
export const REWIND_FROM_DAYS = 28;

/** The long break a gap of `gapDays` without a completed row is, on the 4x4 path (R60). */
export function longBreakOf(gapDays: number): LongBreak {
  if (gapDays >= REWIND_FROM_DAYS) return { kind: 'rewind', gapDays };
  if (gapDays >= ASK_FROM_DAYS) {
    const defaultChoice = gapDays >= EASE_BACK_IN_DEFAULT_FROM_DAYS ? 'easeBackIn' : 'pickUp';
    return { kind: 'ask', gapDays, defaultChoice };
  }
  return { kind: 'none' };
}
