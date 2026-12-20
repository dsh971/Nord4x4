import { generateVoyage } from '../../domain/program/generateVoyage';
import type { Program, VoyageEntry, VoyageWeek, WeekRow } from '../../domain/program/voyage';
import type { HeartRateZone } from '../../domain/session/sessionPlan';
import { MINUTE } from '../../domain/time';
import { BENCHMARK } from '../benchmark';
import { EASY_ROWS } from '../easyRows';

// Draft numbers from the R10 table, sent to the coach in docs/review/coach-review.md (R17).
const ZONE_80_85: HeartRateZone = { lowPercentOfMax: 80, highPercentOfMax: 85 };
const ZONE_85_90: HeartRateZone = { lowPercentOfMax: 85, highPercentOfMax: 90 };
const ZONE_85_95: HeartRateZone = { lowPercentOfMax: 85, highPercentOfMax: 95 };
const ZONE_90_95: HeartRateZone = { lowPercentOfMax: 90, highPercentOfMax: 95 };

// Easy, hard, easy keeps hard sessions apart in the list; the long row ends the week (R14).
// The benchmark opens the voyage as a baseline and closes it as the retest (R45).
const TRAINING_WEEK: readonly WeekRow[] = ['easy', 'hard', 'long'];

const WEEKS: readonly VoyageWeek[] = [
  {
    week: 1,
    hard: {
      pushCount: 4,
      pushMs: 1 * MINUTE,
      restMs: 2 * MINUTE,
      pushZone: ZONE_80_85,
      hasOptionalFifthPush: false,
    },
    rows: ['benchmark', 'hard', 'easy'],
  },
  {
    week: 2,
    hard: {
      pushCount: 4,
      pushMs: 2 * MINUTE,
      restMs: 2 * MINUTE,
      pushZone: ZONE_80_85,
      hasOptionalFifthPush: false,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 3,
    hard: {
      pushCount: 3,
      pushMs: 3 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_85_90,
      hasOptionalFifthPush: false,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 4,
    hard: {
      pushCount: 2,
      pushMs: 4 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_85_90,
      hasOptionalFifthPush: false,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 5,
    hard: {
      pushCount: 3,
      pushMs: 4 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_85_90,
      hasOptionalFifthPush: false,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 6,
    hard: {
      pushCount: 4,
      pushMs: 4 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_85_95,
      hasOptionalFifthPush: false,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 7,
    hard: {
      pushCount: 4,
      pushMs: 4 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_90_95,
      hasOptionalFifthPush: true,
    },
    rows: TRAINING_WEEK,
  },
  {
    week: 8,
    hard: {
      pushCount: 4,
      pushMs: 4 * MINUTE,
      restMs: 3 * MINUTE,
      pushZone: ZONE_90_95,
      hasOptionalFifthPush: false,
    },
    rows: ['hard', 'benchmark'],
  },
];

/** The Beginner 4x4 voyage: 23 sessions over 8 weeks (R10). Raise `version` with any change to the weeks. */
export const BEGINNER_PROGRAM: Program = {
  id: 'beginner',
  version: 1,
  weeks: WEEKS,
  easyRows: EASY_ROWS,
  longRow: { multiplier: 1.5, roundToMinutes: 5 },
  shortOnTimePushMs: 4 * MINUTE,
  benchmark: BENCHMARK,
};

/** The Beginner voyage's 23 sessions in order, checked against the program's rules. */
export const BEGINNER_VOYAGE: readonly VoyageEntry[] = generateVoyage(BEGINNER_PROGRAM);
