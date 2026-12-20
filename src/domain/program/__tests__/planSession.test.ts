import { hardSession } from '../../session/sessionBuilders';
import { plannedLengthMs, type SessionPlan, type TimedSegment } from '../../session/sessionPlan';
import { MINUTE, SECOND } from '../../time';
import { easyRowSegments } from '../easyRowFormats';
import { generateVoyage } from '../generateVoyage';
import {
  longRowMinutes,
  planBenchmark,
  planEasyRow,
  planHardSession,
  planHardSessionWithFifthPush,
} from '../planSession';
import { hasOptionalFifthPush, type EasyEntry, type HardEntry } from '../voyage';
import { TEST_PROGRAM } from './testProgram';

const voyage = generateVoyage(TEST_PROGRAM);
const hardOf = (week: number): HardEntry => {
  const entry = voyage.find((candidate) => candidate.kind === 'hard' && candidate.week === week);
  if (entry?.kind !== 'hard') throw new Error(`No hard session in week ${week}`);
  return entry;
};
const easyOf = (week: number, isLong: boolean): EasyEntry => {
  const entry = voyage.find(
    (candidate) =>
      candidate.kind === 'easy' && candidate.week === week && candidate.isLong === isLong,
  );
  if (entry?.kind !== 'easy') throw new Error(`No such easy row in week ${week}`);
  return entry;
};
const timed = (plan: SessionPlan): readonly TimedSegment[] =>
  plan.segments.flatMap((segment) => (segment.type === 'open' ? [] : [segment]));
const minutes = (plan: SessionPlan) => (plannedLengthMs(plan) ?? NaN) / MINUTE;

describe('planHardSession', () => {
  it('rows the week’s pushes, rests and zone as planned', () => {
    const plan = planHardSession(hardOf(2), TEST_PROGRAM, {
      coachingMode: 'hr',
      isShortOnTime: false,
    });
    expect(plan).toEqual(
      hardSession({
        pushCount: 2,
        pushMs: 2 * MINUTE,
        restMs: 2 * MINUTE,
        pushZone: { lowPercentOfMax: 85, highPercentOfMax: 90 },
        coachingMode: 'hr',
      }),
    );
  });

  it('short on time rows one push of the program’s length at the week’s zone (R12)', () => {
    const plan = planHardSession(hardOf(2), TEST_PROGRAM, {
      coachingMode: 'hr',
      isShortOnTime: true,
    });
    const pushes = timed(plan).filter((segment) => segment.type === 'push');
    expect(pushes.map((push) => [push.durationMs, push.targetZone])).toEqual([
      [3 * MINUTE, { lowPercentOfMax: 85, highPercentOfMax: 90 }],
    ]);
    expect(minutes(plan)).toBe(10 + 3 + 5);
  });
});

describe('the fifth push', () => {
  it('only a week that offers one can be planned with it, and it adds one push and its rest', () => {
    const week1 = hardOf(1);
    const week2 = hardOf(2);
    expect(hasOptionalFifthPush(week1)).toBe(false);
    if (!hasOptionalFifthPush(week2)) throw new Error('Week 2 offers a fifth push');
    const plan = planHardSessionWithFifthPush(week2, 'hr');
    const asPlanned = planHardSession(week2, TEST_PROGRAM, {
      coachingMode: 'hr',
      isShortOnTime: false,
    });
    expect(minutes(plan) - minutes(asPlanned)).toBe(2 + 2);

    // @ts-expect-error A hard session not narrowed by hasOptionalFifthPush can't ask for a fifth push.
    planHardSessionWithFifthPush(week1, 'hr');
  });
});

describe('easy rows', () => {
  it('a long row rounds to the nearest step, not up (R14)', () => {
    expect(longRowMinutes(30, TEST_PROGRAM)).toBe(40); // 42
    expect(longRowMinutes(20, TEST_PROGRAM)).toBe(30); // 28
    expect(longRowMinutes(45, TEST_PROGRAM)).toBe(65); // 63
    const long = planEasyRow(easyOf(2, true), TEST_PROGRAM, {
      coachingMode: 'hr',
      easyRowLength: 30,
    });
    expect(minutes(long)).toBe(40);
  });

  it('a steady row is one block at the remembered length, in the steady zone', () => {
    const plan = planEasyRow(easyOf(1, false), TEST_PROGRAM, {
      coachingMode: 'hr',
      easyRowLength: 20,
    });
    expect(timed(plan).map((segment) => [segment.durationMs, segment.targetZone])).toEqual([
      [20 * MINUTE, { lowPercentOfMax: 60, highPercentOfMax: 70 }],
    ]);
  });

  it('the ladder shares the row by its steps’ shares, at each step’s rate', () => {
    const plan = planEasyRow(easyOf(2, false), TEST_PROGRAM, {
      coachingMode: 'hr',
      easyRowLength: 30,
    });
    expect(
      timed(plan).map((segment) => [
        segment.strokesPerMinute,
        segment.durationMs,
        segment.strokeRateRange,
      ]),
    ).toEqual([
      [18, 10 * MINUTE, { low: 17, high: 19 }],
      [22, 20 * MINUTE, { low: 21, high: 23 }],
    ]);
  });

  it('a ladder that doesn’t split evenly keeps whole seconds and still ends on time', () => {
    const lengthMs = 1000 * SECOND + 1;
    const segments = easyRowSegments('rateLadder', lengthMs, TEST_PROGRAM.easyRows);
    expect(segments.map((segment) => segment.durationMs)).toEqual([333 * SECOND, 667 * SECOND + 1]);
  });

  it('the technique row names each drill, then rows full strokes to the end', () => {
    const plan = planEasyRow(easyOf(2, true), TEST_PROGRAM, {
      coachingMode: 'hr',
      easyRowLength: 20,
    });
    expect(timed(plan).map((segment) => [segment.durationMs / MINUTE, segment.drill])).toEqual([
      [2, undefined],
      [1, 'Drill A'],
      [1, 'Drill B'],
      [26, 'Full stroke'],
    ]);
  });

  it('every format stays in the steady zone the whole way', () => {
    for (const format of ['steady', 'rateLadder', 'technique'] as const) {
      const plan = planEasyRow(easyOf(1, false), TEST_PROGRAM, {
        coachingMode: 'hr',
        easyRowLength: 20,
        format,
      });
      expect(new Set(timed(plan).map((segment) => JSON.stringify(segment.targetZone)))).toEqual(
        new Set([JSON.stringify({ lowPercentOfMax: 60, highPercentOfMax: 70 })]),
      );
    }
  });

  it('a format swapped on the card is the one rowed (R16)', () => {
    const plan = planEasyRow(easyOf(1, false), TEST_PROGRAM, {
      coachingMode: 'hr',
      easyRowLength: 20,
      format: 'technique',
    });
    expect(timed(plan).map((segment) => segment.drill)).toContain('Drill A');
  });
});

describe('planBenchmark', () => {
  it('is the program’s fixed length at its fixed rate (R45)', () => {
    const plan = planBenchmark(TEST_PROGRAM, 'effort');
    expect(
      timed(plan).map((segment) => [
        segment.type,
        segment.durationMs,
        segment.strokesPerMinute,
        segment.strokeRateRange,
      ]),
    ).toEqual([['benchmark', 10 * MINUTE, 22, { low: 22, high: 22 }]]);
  });
});
