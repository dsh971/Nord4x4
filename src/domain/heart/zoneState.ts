import type { SegmentType } from '../session/sessionPlan';
import type { BpmBand } from './zones';

/** The heart-rate zone states the gauge can show (R50). */
export type ZoneState = 'inZone' | 'easeOff' | 'build' | 'recovering';

// "Build ▼" waits out the HR ramp: never in a push's first 90 s, or in pushes under 3 minutes (R50).
const BUILD_AFTER_MS = 90_000;
const BUILD_MIN_PUSH_MS = 180_000;

/** One moment of a segment with a heart reading, as the zone chip judges it. */
export type ZoneMoment = {
  readonly segmentType: SegmentType;
  /** The segment's length; null for Row freely, which has no end. */
  readonly segmentMs: number | null;
  readonly intoSegmentMs: number;
  readonly bpm: number;
  readonly target: BpmBand | null;
  /** Max HR from age rather than measured: "Build ▼" never shows then (R50). */
  readonly isMaxEstimated: boolean;
  /** The ease-off glow is on (R36). */
  readonly isGlowing: boolean;
};

/**
 * The zone chip for a moment, or null for none (R36, R50). Above the target band but short of
 * ease-off, no chip shows: the bpm and the target line already say it, and "In zone" would be untrue
 * (decided 2026-11-05).
 */
export function zoneStateOf(moment: ZoneMoment): ZoneState | null {
  const { target, bpm } = moment;
  if (moment.isGlowing) {
    return 'easeOff';
  }
  if (moment.segmentType === 'rest') {
    return 'recovering';
  }
  if (target === null || bpm > target.highBpm) {
    return null;
  }
  if (bpm >= target.lowBpm) {
    return 'inZone';
  }
  const canBuild =
    moment.segmentType === 'push' &&
    moment.segmentMs !== null &&
    moment.segmentMs >= BUILD_MIN_PUSH_MS &&
    moment.intoSegmentMs >= BUILD_AFTER_MS &&
    !moment.isMaxEstimated;
  return canBuild ? 'build' : null;
}
