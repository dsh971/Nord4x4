import type { Level, MaxHeartRate } from '../profile/profile';
import type { CoachingMode } from '../session/sessionPlan';

// On the Beginner voyage, weeks 1–4 coach by effort whatever the strap says (KTD21, 2026-11-20).
const EFFORT_ONLY_THROUGH_WEEK = 4;

/** The row being coached: a casual row, or a voyage session at its level and week. */
export type CoachedRow =
  | { readonly kind: 'casual' }
  | { readonly kind: 'voyage'; readonly level: Level; readonly week: number };

/** What decides whether bpm or effort leads a row. */
export type CoachingInputs = {
  readonly maxHeartRate: MaxHeartRate;
  /** Null until the rower answers R5's question; unanswered is treated as "yes". */
  readonly takesHeartRateMedication: boolean | null;
  readonly hasStrap: boolean;
  readonly row: CoachedRow;
};

/**
 * Whether a row coaches by bpm or by effort (R30, R57, KTD21): effort with no strap, with heart-rate
 * medication, with a max estimated from age, or in weeks 1–4 of the Beginner voyage.
 */
export function coachingModeFor(inputs: CoachingInputs): CoachingMode {
  const canTrustBpm =
    inputs.hasStrap &&
    inputs.takesHeartRateMedication === false &&
    inputs.maxHeartRate.source === 'known' &&
    !isEffortOnlyWeek(inputs.row);
  return canTrustBpm ? 'hr' : 'effort';
}

function isEffortOnlyWeek(row: CoachedRow): boolean {
  return row.kind === 'voyage' && row.level === 'beginner' && row.week <= EFFORT_ONLY_THROUGH_WEEK;
}
