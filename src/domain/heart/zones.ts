import type { HeartRateZone } from '../session/sessionPlan';

/** A zone in beats per minute at one max HR. */
export type BpmBand = { readonly lowBpm: number; readonly highBpm: number };

/** The bpm band a zone covers at a max HR, each edge rounded to a whole beat (R4). */
export function bpmBandOf(zone: HeartRateZone, maxHeartRate: number): BpmBand {
  assertPositive(maxHeartRate, 'Max heart rate');
  return {
    lowBpm: edgeBpm(maxHeartRate, zone.lowPercentOfMax),
    highBpm: edgeBpm(maxHeartRate, zone.highPercentOfMax),
  };
}

/**
 * The highest whole max HR at which `bpm` still reaches a zone edge of `percentOfMax`, as
 * `bpmBandOf` rounds it.
 */
export function highestMaxReaching(bpm: number, percentOfMax: number): number {
  assertPositive(percentOfMax, 'A zone edge');
  // A first guess from the exact edge, then stepped onto the rounded one.
  let max = Math.floor(((bpm + 0.5) * 100) / percentOfMax);
  while (max > 0 && edgeBpm(max, percentOfMax) > bpm) {
    max -= 1;
  }
  while (edgeBpm(max + 1, percentOfMax) <= bpm) {
    max += 1;
  }
  return max;
}

/** Max HR estimated from age as 208 − 0.7 × age, to the nearest beat (R4). */
export function estimateMaxHeartRate(age: number): number {
  assertPositive(age, 'Age');
  return Math.round(208 - 0.7 * age);
}

function edgeBpm(maxHeartRate: number, percentOfMax: number): number {
  return Math.round((maxHeartRate * percentOfMax) / 100);
}

function assertPositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number; got ${value}`);
  }
}
