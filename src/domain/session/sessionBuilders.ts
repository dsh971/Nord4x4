import {
  DEFAULT_GET_SEATED_HOLD_MS,
  isWorkSegment,
  type CoachingMode,
  type HeartRateZone,
  type SessionPlan,
  type StrokeRateRange,
  type TimedSegment,
  type TimedSegmentOf,
} from './sessionPlan';
import { MINUTE, SECOND } from '../time';

/** A kind of rowing's drum rate and the range around it the rower aims for. */
export type RowingRate = {
  readonly strokesPerMinute: number;
  readonly strokeRateRange: StrokeRateRange;
};

/** Pushes and pickups: the drum at 27, aiming for 26–28 as the boards show it. */
export const PUSH_RATE: RowingRate = {
  strokesPerMinute: 27,
  strokeRateRange: { low: 26, high: 28 },
};
/** Warm-ups, rests, easy rowing and cool-downs. The range is draft copy for the coach review (R17). */
export const EASY_RATE: RowingRate = {
  strokesPerMinute: 20,
  strokeRateRange: { low: 18, high: 22 },
};

/** One timed segment, with the rate and scene its type rows at, aimed at `zone` if it has one. */
export function timedSegment<T extends TimedSegment['type']>(
  type: T,
  durationMs: number,
  zone: HeartRateZone | null = null,
): TimedSegmentOf<T> {
  const isWork = isWorkSegment(type);
  const segment: TimedSegment = {
    type,
    durationMs,
    targetZone: zone,
    ...(isWork ? PUSH_RATE : EASY_RATE),
    scene: isWork ? 'work' : type === 'rest' ? 'rest' : 'easy',
  };
  // TypeScript can't narrow a conditional return type from `type`; the literal above is built from it.
  return segment as TimedSegmentOf<T>;
}

/** The 10-minute warm-up of every hard session, with two 20 s pickups aimed at the pushes' zone (R10). */
export function warmUpWithPickups(pickupZone: HeartRateZone): TimedSegment[] {
  return [
    timedSegment('warmUp', 5 * MINUTE),
    timedSegment('pickup', 20 * SECOND, pickupZone),
    timedSegment('warmUp', 100 * SECOND),
    timedSegment('pickup', 20 * SECOND, pickupZone),
    timedSegment('warmUp', 160 * SECOND),
  ];
}

/** A hard session (R10): the warm-up, `pushCount` pushes with rests between, then a 5-minute cool-down. */
export function hardSession(options: {
  readonly pushCount: number;
  readonly pushMs: number;
  readonly restMs: number;
  readonly pushZone: HeartRateZone;
  readonly coachingMode: CoachingMode;
}): SessionPlan {
  const work: TimedSegment[] = [];
  for (let push = 0; push < options.pushCount; push += 1) {
    if (push > 0) {
      work.push(timedSegment('rest', options.restMs));
    }
    work.push(timedSegment('push', options.pushMs, options.pushZone));
  }
  return {
    segments: [
      ...warmUpWithPickups(options.pushZone),
      ...work,
      timedSegment('coolDown', 5 * MINUTE),
    ],
    getSeatedHoldMs: DEFAULT_GET_SEATED_HOLD_MS,
    coachingMode: options.coachingMode,
  };
}
