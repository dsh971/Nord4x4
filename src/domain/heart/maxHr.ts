import type { HeartRateSample } from '../rows/rowRecord';
import type { SessionPlan } from '../session/sessionPlan';
import { credibleReadings, judgeHardSession, type HardSessionResult } from './scoring';

// R37: a reading has to hold this long above max before it counts; shorter is a spike.
const SUSTAINED_MS = 5_000;
// A run needs two readings, so one stray reading held until the next can't count as sustained.
const MIN_READINGS_IN_RUN = 2;
const MISSES_TO_LOWER = 3;
// A strap reading low shouldn't wreck every zone in one step (draft for the coach, 2026-12-23).
const MAX_LOWERING_BPM = 20;

/** A change to max HR for the rower to accept or decline (R37). */
export type MaxHeartRateProposal = { readonly kind: 'raise' | 'lower'; readonly bpm: number };

/**
 * What the lowering rule remembers, oldest first: each session's result, and a reset whenever max
 * changed (by an accepted suggestion or in Settings) or a suggestion was closed without being
 * accepted. Only sessions after the last reset count.
 */
export type MaxHeartRateHistoryEntry = HardSessionResult | { readonly kind: 'reset' };

/** A session's result, to add to the history, and the change to max to suggest now. */
export type SessionReview = {
  readonly result: HardSessionResult;
  readonly proposal: MaxHeartRateProposal | null;
};

/**
 * Judges any finished row and decides the one change to max HR to suggest, if any (R37). Only a
 * row coached by bpm suggests anything (R30). A raise can come from any part of any such row and
 * wins over a lowering; a lowering needs this session and the two judged ones before it, since
 * the last reset, all to have missed.
 */
export function reviewSession(
  plan: SessionPlan,
  samples: readonly HeartRateSample[],
  history: readonly MaxHeartRateHistoryEntry[],
  maxHeartRate: number,
): SessionReview {
  const result = judgeHardSession(plan, samples, maxHeartRate);
  if (plan.coachingMode !== 'hr') {
    return { result, proposal: null };
  }
  const raise = proposeRaise(samples, maxHeartRate);
  if (raise !== null || result.kind === 'notJudged') {
    return { result, proposal: raise };
  }
  return { result, proposal: proposeLowering([...history, result], maxHeartRate) };
}

// The highest bpm held above max for at least 5 s over at least two readings. Readings past the
// credible cap are dropped, which breaks a run like a gap.
function proposeRaise(
  samples: readonly HeartRateSample[],
  maxHeartRate: number,
): MaxHeartRateProposal | null {
  const held = credibleReadings(samples, maxHeartRate);
  const candidates = [...new Set(held.map((reading) => reading.bpm))]
    .filter((bpm) => bpm > maxHeartRate)
    .sort((a, b) => b - a);
  for (const floor of candidates) {
    let runMs = 0;
    let runReadings = 0;
    let runEndMs: number | null = null;
    for (const reading of held) {
      if (reading.bpm < floor) {
        runEndMs = null;
        continue;
      }
      const isContinuing = runEndMs !== null && reading.fromMs === runEndMs;
      runMs = (isContinuing ? runMs : 0) + (reading.toMs - reading.fromMs);
      runReadings = (isContinuing ? runReadings : 0) + 1;
      runEndMs = reading.toMs;
      if (runMs >= SUSTAINED_MS && runReadings >= MIN_READINGS_IN_RUN) {
        return { kind: 'raise', bpm: floor };
      }
    }
  }
  return null;
}

// Lowers to the gentlest implied max of the last three judged sessions since the last reset when
// all three missed, at most 20 bpm down.
function proposeLowering(
  history: readonly MaxHeartRateHistoryEntry[],
  maxHeartRate: number,
): MaxHeartRateProposal | null {
  const lastReset = history.map((entry) => entry.kind).lastIndexOf('reset');
  const implied = history
    .slice(lastReset + 1)
    .flatMap((entry) => (entry.kind === 'judged' ? [entry.impliedMaxHeartRate] : []))
    .slice(-MISSES_TO_LOWER);
  const isEveryMiss = implied.every((impliedMax) => impliedMax < maxHeartRate);
  if (implied.length < MISSES_TO_LOWER || !isEveryMiss) {
    return null;
  }
  return { kind: 'lower', bpm: Math.max(...implied, maxHeartRate - MAX_LOWERING_BPM) };
}
