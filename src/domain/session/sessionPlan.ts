/** Kinds of segment a session can hold. Pickups are the short bursts inside a warm-up. */
export type SegmentType =
  'warmUp' | 'pickup' | 'push' | 'rest' | 'easy' | 'steady' | 'coolDown' | 'benchmark' | 'open';

/** How the scene paints a segment (R27). */
export type SceneState = 'work' | 'rest' | 'horn' | 'easy' | 'swell' | 'rough';

/** Whether coaching reads bpm or perceived effort (KTD21). */
export type CoachingMode = 'hr' | 'effort';

/** How hard a steady block is coached: it picks the effort-mode guide, and Hard shows the stop line (R57, R61). */
export type EffortLevel = 'easy' | 'intermediate' | 'hard';

/** A heart-rate target as a share of max HR, in percent. */
export type HeartRateZone = {
  readonly lowPercentOfMax: number;
  readonly highPercentOfMax: number;
};

/** A stroke rate to aim for, in strokes per minute. */
export type StrokeRateRange = { readonly low: number; readonly high: number };

type SegmentBase = {
  readonly targetZone: HeartRateZone | null;
  /** The drum's rate: one catch per stroke (KTD12; v1 measures no strokes). */
  readonly strokesPerMinute: number;
  /** The stroke rate the rower aims for, around the drum's rate; the gauge shows it (R29). */
  readonly strokeRateRange: StrokeRateRange;
  readonly scene: SceneState;
  /** A technique row's drill, which the gauge names in place of the segment's type (R13). */
  readonly drill?: string;
};

/** A steady block; a casual row's block carries its effort's level, other steady blocks coach as Easy. */
export type SteadySegment = SegmentBase & {
  readonly type: 'steady';
  readonly durationMs: number;
  readonly effortLevel?: EffortLevel;
};

/** A timed segment other than a steady block, which can't carry an effort level. */
export type UnleveledSegment = SegmentBase & {
  readonly type: Exclude<SegmentType, 'open' | 'steady'>;
  readonly durationMs: number;
  readonly effortLevel?: never;
};

/** A segment with a fixed length. Only a steady block can carry an effort level. */
export type TimedSegment = SteadySegment | UnleveledSegment;

/** The timed segment of one type: a steady block, or another segment of exactly that type. */
export type TimedSegmentOf<T extends TimedSegment['type']> = T extends 'steady'
  ? SteadySegment
  : UnleveledSegment & { readonly type: T };

/** Row freely: one segment with no end, which counts time up (R52). */
export type OpenSegment = SegmentBase & { readonly type: 'open'; readonly effortLevel?: never };

export type Segment = TimedSegment | OpenSegment;

/** One session to row: a list of timed segments, or a single open segment. */
export type SessionPlan = {
  readonly segments: readonly TimedSegment[] | readonly [OpenSegment];
  readonly getSeatedHoldMs: number;
  readonly coachingMode: CoachingMode;
};

/** A segment and where it sits on the session's timeline; only an open segment has no end. */
export type SegmentTiming =
  | { readonly segment: TimedSegment; readonly startMs: number; readonly endMs: number }
  | { readonly segment: OpenSegment; readonly startMs: number; readonly endMs: null };

/** The kinds of segment that are work: pushes, and the pickups inside a warm-up. */
export type WorkSegmentType = Extract<SegmentType, 'push' | 'pickup'>;

/** Whether a kind of segment is work: pushes, and the pickups inside a warm-up. */
export function isWorkSegment(type: SegmentType): type is WorkSegmentType {
  return type === 'push' || type === 'pickup';
}

/** The default Get seated hold time (R23). */
export const DEFAULT_GET_SEATED_HOLD_MS = 20_000;

/**
 * Throws if the plan can't be rowed: no segments, a non-positive length or rate, a rate range that
 * doesn't hold its drum rate, or a negative hold.
 */
export function validateSessionPlan(plan: SessionPlan): void {
  if (plan.segments.length === 0) {
    throw new Error('A session plan needs at least one segment');
  }
  if (!Number.isFinite(plan.getSeatedHoldMs) || plan.getSeatedHoldMs < 0) {
    throw new Error(`Get seated hold must be zero or more ms; got ${plan.getSeatedHoldMs}`);
  }
  plan.segments.forEach((segment: Segment, index) => {
    if (!Number.isFinite(segment.strokesPerMinute) || segment.strokesPerMinute <= 0) {
      throw new Error(
        `Segment ${index} stroke rate must be a positive number; got ${segment.strokesPerMinute}`,
      );
    }
    const { low, high } = segment.strokeRateRange;
    if (!(low <= segment.strokesPerMinute && segment.strokesPerMinute <= high)) {
      throw new Error(
        `Segment ${index} stroke rate range ${low}–${high} must hold its drum rate ${segment.strokesPerMinute}`,
      );
    }
    if (
      segment.type !== 'open' &&
      !(Number.isFinite(segment.durationMs) && segment.durationMs > 0)
    ) {
      throw new Error(
        `Segment ${index} length must be a positive number of ms; got ${segment.durationMs}`,
      );
    }
  });
}

/** Start and end of every segment, measured from the moment rowing starts. */
export function segmentTimings(plan: SessionPlan): readonly SegmentTiming[] {
  let startMs = 0;
  return plan.segments.map((segment: Segment): SegmentTiming => {
    if (segment.type === 'open') {
      return { segment, startMs, endMs: null };
    }
    const timing = { segment, startMs, endMs: startMs + segment.durationMs };
    startMs = timing.endMs;
    return timing;
  });
}

/** The session's planned length in ms, or null for Row freely. */
export function plannedLengthMs(plan: SessionPlan): number | null {
  const last = segmentTimings(plan).at(-1);
  return last?.endMs ?? null;
}

/** Which push or pickup a segment is among its own kind, counting from 0, out of how many; null if it isn't work (R29). */
export function workPositionAt(
  plan: SessionPlan,
  segmentIndex: number,
): {
  readonly kind: WorkSegmentType;
  readonly index: number;
  readonly count: number;
} | null {
  const type = plan.segments[segmentIndex]?.type;
  if (type === undefined || !isWorkSegment(type)) {
    return null;
  }
  const ofKind: number[] = plan.segments.flatMap((segment: Segment, index) =>
    segment.type === type ? [index] : [],
  );
  return { kind: type, index: ofKind.indexOf(segmentIndex), count: ofKind.length };
}

/**
 * Which push a segment is, counting from 0, out of how many; null if it isn't a push. Pickups never
 * count: the ease-off bells ring once per push (R36).
 */
export function pushPositionAt(
  plan: SessionPlan,
  segmentIndex: number,
): { readonly index: number; readonly count: number } | null {
  const work = workPositionAt(plan, segmentIndex);
  return work?.kind === 'push' ? { index: work.index, count: work.count } : null;
}
