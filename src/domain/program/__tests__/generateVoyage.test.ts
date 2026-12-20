import { MINUTE } from '../../time';
import { generateVoyage } from '../generateVoyage';
import type { Program, VoyageWeek, WeekRow } from '../voyage';
import { TEST_PROGRAM } from './testProgram';

function withRows(...weekRows: (readonly WeekRow[])[]): Program {
  const [template] = TEST_PROGRAM.weeks;
  if (!template) throw new Error('The test program has no weeks');
  const weeks: VoyageWeek[] = weekRows.map((rows, index) => ({
    ...template,
    week: index + 1,
    rows,
  }));
  return { ...TEST_PROGRAM, weeks };
}

describe('generateVoyage', () => {
  it('lists every row in week order, with easy rows taking the formats in turn across weeks', () => {
    expect(
      generateVoyage(TEST_PROGRAM).map((entry) =>
        entry.kind === 'easy'
          ? `w${entry.week} ${entry.isLong ? 'long' : 'easy'} ${entry.format}`
          : `w${entry.week} ${entry.kind}`,
      ),
    ).toEqual([
      'w1 benchmark',
      'w1 hard',
      'w1 easy steady',
      'w2 easy rateLadder',
      'w2 hard',
      'w2 long technique',
      'w3 easy steady',
      'w3 hard',
      'w3 benchmark',
    ]);
  });

  it('gives each hard session its own week’s numbers', () => {
    const hard = generateVoyage(TEST_PROGRAM).flatMap((entry) =>
      entry.kind === 'hard' ? [entry.hard.pushMs / MINUTE] : [],
    );
    expect(hard).toEqual([1, 2, 3]);
  });
});

describe('generateVoyage refuses a program that breaks the voyage’s rules', () => {
  it.each<[string, Program, RegExp]>([
    ['no weeks', { ...TEST_PROGRAM, weeks: [] }, /has no weeks/],
    [
      'a week with two hard sessions',
      withRows(['hard', 'easy', 'hard']),
      /needs one hard session; it has 2/,
    ],
    [
      'a week with no hard session',
      withRows(['hard'], ['easy', 'long']),
      /week 2 needs one hard session; it has 0/,
    ],
    [
      'hard sessions next to each other across weeks',
      withRows(['easy', 'hard'], ['hard', 'easy']),
      /two hard sessions next to each other/,
    ],
    ['a long row in week 1', withRows(['hard', 'long']), /week 1 has a long row/],
    [
      'two long rows in a week',
      withRows(['hard'], ['long', 'hard', 'long']),
      /week 2 has a long row/,
    ],
    [
      'a benchmark in a middle week',
      withRows(['hard'], ['benchmark', 'hard'], ['hard']),
      /week 2 has a benchmark row/,
    ],
    [
      'weeks out of order',
      {
        ...TEST_PROGRAM,
        weeks: TEST_PROGRAM.weeks.map((week, index) => ({ ...week, week: index + 2 })),
      },
      /numbers week 1 as 2/,
    ],
    [
      'drills that leave under a minute of full strokes in the shortest easy row',
      {
        ...TEST_PROGRAM,
        easyRows: { ...TEST_PROGRAM.easyRows, techniqueWarmUpMs: 17 * MINUTE + 1 },
      },
      /don't leave a minute of full strokes in a 20-minute row/,
    ],
    [
      'a ladder step whose range doesn’t hold its rate',
      {
        ...TEST_PROGRAM,
        easyRows: {
          ...TEST_PROGRAM.easyRows,
          ladder: [{ strokesPerMinute: 18, strokeRateRange: { low: 19, high: 21 }, share: 1 }],
        },
      },
      /ladder step at 18 spm/,
    ],
  ])('%s', (_case, program, message) => {
    expect(() => generateVoyage(program)).toThrow(message);
  });
});
