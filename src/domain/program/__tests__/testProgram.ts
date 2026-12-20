import { MINUTE } from '../../time';
import type { Program } from '../voyage';

/**
 * A small program for the planner's logic, so these tests don't move with the Beginner draft. Its
 * ladder steps are uneven, and its long row is 1.4×, where rounding to the nearest step and rounding
 * up give different lengths.
 */
export const TEST_PROGRAM: Program = {
  id: 'test',
  version: 1,
  weeks: [
    {
      week: 1,
      hard: {
        pushCount: 2,
        pushMs: 1 * MINUTE,
        restMs: 1 * MINUTE,
        pushZone: { lowPercentOfMax: 80, highPercentOfMax: 85 },
        hasOptionalFifthPush: false,
      },
      rows: ['benchmark', 'hard', 'easy'],
    },
    {
      week: 2,
      hard: {
        pushCount: 2,
        pushMs: 2 * MINUTE,
        restMs: 2 * MINUTE,
        pushZone: { lowPercentOfMax: 85, highPercentOfMax: 90 },
        hasOptionalFifthPush: true,
      },
      rows: ['easy', 'hard', 'long'],
    },
    {
      week: 3,
      hard: {
        pushCount: 1,
        pushMs: 3 * MINUTE,
        restMs: 2 * MINUTE,
        pushZone: { lowPercentOfMax: 90, highPercentOfMax: 95 },
        hasOptionalFifthPush: false,
      },
      rows: ['easy', 'hard', 'benchmark'],
    },
  ],
  easyRows: {
    zone: { lowPercentOfMax: 60, highPercentOfMax: 70 },
    ladder: [
      { strokesPerMinute: 18, strokeRateRange: { low: 17, high: 19 }, share: 1 },
      { strokesPerMinute: 22, strokeRateRange: { low: 21, high: 23 }, share: 2 },
    ],
    techniqueWarmUpMs: 2 * MINUTE,
    techniqueDrills: [
      { name: 'Drill A', durationMs: 1 * MINUTE },
      { name: 'Drill B', durationMs: 1 * MINUTE },
    ],
    techniqueFinish: 'Full stroke',
  },
  longRow: { multiplier: 1.4, roundToMinutes: 5 },
  shortOnTimePushMs: 3 * MINUTE,
  benchmark: { durationMs: 10 * MINUTE, strokesPerMinute: 22 },
};
