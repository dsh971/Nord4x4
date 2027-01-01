import type { HeartRateSample } from '../rows/rowRecord';
import { segmentTimings, type SessionPlan } from '../session/sessionPlan';
import { MINUTE } from '../time';
import { MAX_READING_GAP_MS } from './easeOff';
import { bpmBandOf, highestMaxReaching } from './zones';

// R35: long pushes are judged on their last 3 minutes, 3–4 minute pushes on their second half.
const JUDGE_LAST_MS = 3 * MINUTE;
const JUDGE_LAST_ONLY_FROM_MS = 4 * MINUTE;
const SCORED_FROM_MS = 3 * MINUTE;
// Readings outside these bounds are strap glitches, counted as no reading: many straps send 0 with
// poor skin contact, and a rate this far over max is more likely noise than the rower (drafts for
// the coach, 2026-12-31).
const MIN_CREDIBLE_BPM = 30;
const MAX_CREDIBLE_ABOVE_MAX_BPM = 20;

/** How one push did against its zone (R35). Times are in ms of the judged part of the push. */
export type PushScore =
  | { readonly kind: 'notScored'; readonly pushIndex: number }
  | {
      readonly kind: 'scored';
      readonly pushIndex: number;
      readonly judgedMs: number;
      /** Judged time covered by a reading; the rest had none, which is neither in nor out of zone. */
      readonly readingMs: number;
      readonly inZoneMs: number;
      /** Judged time at or above the zone's lower edge, in zone or over it. */
      readonly reachedZoneMs: number;
    };

/**
 * A session as R37's lowering rule sees it. It is judged only when it was coached by bpm, has
 * scored pushes, and readings cover at least half their judged time; any other row says nothing
 * about max.
 */
export type HardSessionResult =
  | { readonly kind: 'notJudged' }
  | {
      readonly kind: 'judged';
      /**
       * The time-weighted upper median, over the judged readings, of the highest max at which each
       * still reaches its own push's lower edge as the gauge rounds it. At any max, the session
       * missed (less than half its judged reading time reached the zone, decided 2026-12-22)
       * exactly when this is below it.
       */
      readonly impliedMaxHeartRate: number;
    };

type Window = { readonly fromMs: number; readonly toMs: number };
/** A reading and the session time it holds for. */
export type Held = { readonly bpm: number; readonly fromMs: number; readonly toMs: number };

/** The part of a push that is judged, as an offset into it, or null if it isn't scored (R35). */
export function judgedPartOf(pushMs: number): { readonly fromMs: number } | null {
  if (pushMs < SCORED_FROM_MS) {
    return null;
  }
  return { fromMs: pushMs >= JUDGE_LAST_ONLY_FROM_MS ? pushMs - JUDGE_LAST_MS : pushMs / 2 };
}

/** Each push's time in zone from a row's heart samples, which are on the session clock (R35). */
export function scorePushes(
  plan: SessionPlan,
  samples: readonly HeartRateSample[],
  maxHeartRate: number,
): PushScore[] {
  const held = credibleReadings(samples, maxHeartRate);
  return judgedPushes(plan).map(({ pushIndex, window, zone }) => {
    if (window === null || zone === null) {
      return { kind: 'notScored', pushIndex };
    }
    const band = bpmBandOf(zone, maxHeartRate);
    let readingMs = 0;
    let inZoneMs = 0;
    let reachedZoneMs = 0;
    for (const reading of held) {
      const overlapMs = overlap(reading, window);
      readingMs += overlapMs;
      if (reading.bpm >= band.lowBpm) {
        reachedZoneMs += overlapMs;
        if (reading.bpm <= band.highBpm) {
          inZoneMs += overlapMs;
        }
      }
    }
    return {
      kind: 'scored',
      pushIndex,
      judgedMs: window.toMs - window.fromMs,
      readingMs,
      inZoneMs,
      reachedZoneMs,
    };
  });
}

/** What a session's judged pushes say about max HR, for R37's lowering rule. */
export function judgeHardSession(
  plan: SessionPlan,
  samples: readonly HeartRateSample[],
  maxHeartRate: number,
): HardSessionResult {
  if (plan.coachingMode !== 'hr') {
    return { kind: 'notJudged' };
  }
  const held = credibleReadings(samples, maxHeartRate);
  let judgedMs = 0;
  // Each held reading says, for as long as it holds, the highest max at which it reaches its zone.
  const impliedMaxes: Weighted[] = [];
  for (const { window, zone } of judgedPushes(plan)) {
    if (window === null || zone === null) {
      continue;
    }
    judgedMs += window.toMs - window.fromMs;
    for (const reading of held) {
      const weightMs = overlap(reading, window);
      if (weightMs > 0) {
        impliedMaxes.push({
          value: highestMaxReaching(reading.bpm, zone.lowPercentOfMax),
          weightMs,
        });
      }
    }
  }
  const readingMs = impliedMaxes.reduce((sum, implied) => sum + implied.weightMs, 0);
  if (readingMs === 0 || readingMs * 2 < judgedMs) {
    return { kind: 'notJudged' };
  }
  return { kind: 'judged', impliedMaxHeartRate: upperWeightedMedian(impliedMaxes) };
}

/**
 * The held readings a strap can be believed for: from 30 bpm up to 20 above max. A glitch still
 * ends the reading before it, and its own time counts as no reading.
 */
export function credibleReadings(
  samples: readonly HeartRateSample[],
  maxHeartRate: number,
): Held[] {
  return heldReadings(samples).filter(
    (reading) =>
      reading.bpm >= MIN_CREDIBLE_BPM && reading.bpm <= maxHeartRate + MAX_CREDIBLE_ABOVE_MAX_BPM,
  );
}

// Each sample's bpm, held until the next sample. A sample with no next one within ease-off's gap
// holds for no time: as for ease-off, nothing says the rate lasted across the gap. Of two samples
// at one moment only the later counts, so a repeat can't pass as a second reading.
function heldReadings(samples: readonly HeartRateSample[]): Held[] {
  const sorted = [...samples]
    .sort((a, b) => a.atMs - b.atMs)
    .filter((sample, index, all) => all[index + 1]?.atMs !== sample.atMs);
  return sorted.map((sample, index) => {
    const next = sorted[index + 1];
    const isFollowed = next !== undefined && next.atMs - sample.atMs <= MAX_READING_GAP_MS;
    return { bpm: sample.bpm, fromMs: sample.atMs, toMs: isFollowed ? next.atMs : sample.atMs };
  });
}

function judgedPushes(plan: SessionPlan) {
  let pushIndex = 0;
  return segmentTimings(plan).flatMap(({ segment, startMs, endMs }) => {
    if (segment.type !== 'push' || endMs === null) {
      return [];
    }
    const part = judgedPartOf(endMs - startMs);
    const window: Window | null =
      part === null ? null : { fromMs: startMs + part.fromMs, toMs: endMs };
    return [{ pushIndex: pushIndex++, window, zone: segment.targetZone }];
  });
}

function overlap(held: Held, window: Window): number {
  return Math.max(0, Math.min(held.toMs, window.toMs) - Math.max(held.fromMs, window.fromMs));
}

type Weighted = { readonly value: number; readonly weightMs: number };

// The first value with more than half the weight at or below it. Taking the upper one at an exact
// half makes "half the time reached the zone" a pass, as the miss rule decided.
function upperWeightedMedian(values: readonly Weighted[]): number {
  const sorted = [...values].sort((a, b) => a.value - b.value);
  const totalMs = sorted.reduce((sum, entry) => sum + entry.weightMs, 0);
  let belowMs = 0;
  for (const entry of sorted) {
    belowMs += entry.weightMs;
    if (belowMs * 2 > totalMs) {
      return entry.value;
    }
  }
  throw new Error('The median of no readings is undefined');
}
