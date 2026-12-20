import {
  planBenchmark,
  planEasyRow,
  planHardSession,
  planHardSessionWithFifthPush,
} from '../../domain/program/planSession';
import {
  EASY_ROW_FORMATS,
  hasOptionalFifthPush,
  type VoyageEntry,
} from '../../domain/program/voyage';
import { EASY_ROW_LENGTHS, type EasyRowLength } from '../../domain/profile/profile';
import {
  plannedLengthMs,
  validateSessionPlan,
  type SessionPlan,
} from '../../domain/session/sessionPlan';
import { MINUTE } from '../../domain/time';
import { BEGINNER_PROGRAM, BEGINNER_VOYAGE } from '../voyages/beginner';

const minutes = (plan: SessionPlan) => (plannedLengthMs(plan) ?? NaN) / MINUTE;

/** Every session the card can build from an entry, the one it offers first leading. */
function plansFor(entry: VoyageEntry, easyRowLength: EasyRowLength): SessionPlan[] {
  if (entry.kind === 'benchmark') return [planBenchmark(BEGINNER_PROGRAM, 'effort')];
  if (entry.kind === 'easy') {
    return [
      planEasyRow(entry, BEGINNER_PROGRAM, { coachingMode: 'hr', easyRowLength }),
      ...EASY_ROW_FORMATS.map((format) =>
        planEasyRow(entry, BEGINNER_PROGRAM, { coachingMode: 'hr', easyRowLength, format }),
      ),
    ];
  }
  return [
    planHardSession(entry, BEGINNER_PROGRAM, { coachingMode: 'hr', isShortOnTime: false }),
    planHardSession(entry, BEGINNER_PROGRAM, { coachingMode: 'hr', isShortOnTime: true }),
    ...(hasOptionalFifthPush(entry) ? [planHardSessionWithFifthPush(entry, 'hr')] : []),
  ];
}

function describeEntry(entry: VoyageEntry): string {
  const [asCarded] = plansFor(entry, 30);
  const length = asCarded ? minutes(asCarded) : NaN;
  return entry.kind === 'easy'
    ? `w${entry.week} ${entry.isLong ? 'long' : 'easy'} ${entry.format} ${length}`
    : `w${entry.week} ${entry.kind} ${length}`;
}

describe('the Beginner voyage (R10, R12–R14, R45)', () => {
  it('matches the hand-checked list of all 23 sessions, at a remembered 30 minutes', () => {
    expect(BEGINNER_VOYAGE.map(describeEntry)).toEqual([
      'w1 benchmark 12',
      'w1 hard 25',
      'w1 easy steady 30',
      'w2 easy rateLadder 30',
      'w2 hard 29',
      'w2 long technique 45',
      'w3 easy steady 30',
      'w3 hard 30',
      'w3 long rateLadder 45',
      'w4 easy technique 30',
      'w4 hard 26',
      'w4 long steady 45',
      'w5 easy rateLadder 30',
      'w5 hard 33',
      'w5 long technique 45',
      'w6 easy steady 30',
      'w6 hard 40',
      'w6 long rateLadder 45',
      'w7 easy technique 30',
      'w7 hard 40',
      'w7 long steady 45',
      'w8 hard 40',
      'w8 benchmark 12',
    ]);
  });

  it('rows each week’s hard session as the R10 table sets it', () => {
    const table = BEGINNER_VOYAGE.flatMap((entry) =>
      entry.kind === 'hard'
        ? [
            [
              entry.week,
              entry.hard.pushCount,
              entry.hard.pushMs / MINUTE,
              entry.hard.restMs / MINUTE,
              `${entry.hard.pushZone.lowPercentOfMax}–${entry.hard.pushZone.highPercentOfMax}%`,
              entry.hard.hasOptionalFifthPush,
            ],
          ]
        : [],
    );
    // week, pushes, push min, rest min, target, fifth push
    expect(table).toEqual([
      [1, 4, 1, 2, '80–85%', false],
      [2, 4, 2, 2, '80–85%', false],
      [3, 3, 3, 3, '85–90%', false],
      [4, 2, 4, 3, '85–90%', false],
      [5, 3, 4, 3, '85–90%', false],
      [6, 4, 4, 3, '85–95%', false],
      [7, 4, 4, 3, '90–95%', true],
      [8, 4, 4, 3, '90–95%', false],
    ]);
  });

  it('week 7 with its fifth push lasts 47 minutes, and short on time lasts 19 in any week', () => {
    for (const entry of BEGINNER_VOYAGE) {
      if (entry.kind !== 'hard') continue;
      expect(
        minutes(
          planHardSession(entry, BEGINNER_PROGRAM, { coachingMode: 'hr', isShortOnTime: true }),
        ),
      ).toBe(19);
      if (hasOptionalFifthPush(entry)) {
        expect(entry.week).toBe(7);
        expect(minutes(planHardSessionWithFifthPush(entry, 'hr'))).toBe(47);
      }
    }
  });

  it('a long row is 1.5× the remembered length, to the nearest 5 minutes (AE3)', () => {
    const long = BEGINNER_VOYAGE.find((entry) => entry.kind === 'easy' && entry.isLong);
    if (long?.kind !== 'easy') throw new Error('The voyage has no long row');
    const lengthAt = (easyRowLength: EasyRowLength) =>
      minutes(planEasyRow(long, BEGINNER_PROGRAM, { coachingMode: 'hr', easyRowLength }));
    expect([lengthAt(20), lengthAt(30), lengthAt(45)]).toEqual([30, 45, 70]);
  });

  it('every session the card can build, at every easy-row length, can be rowed', () => {
    for (const entry of BEGINNER_VOYAGE) {
      for (const easyRowLength of EASY_ROW_LENGTHS) {
        plansFor(entry, easyRowLength).forEach((plan) => {
          expect(() => validateSessionPlan(plan)).not.toThrow();
        });
      }
    }
  });
});
