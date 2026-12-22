import { longBreakOf } from '../longBreak';

describe('a long break (R60)', () => {
  it.each([
    [6, { kind: 'none' }],
    [7, { kind: 'ask', gapDays: 7, defaultChoice: 'pickUp' }],
    [13, { kind: 'ask', gapDays: 13, defaultChoice: 'pickUp' }],
    [14, { kind: 'ask', gapDays: 14, defaultChoice: 'easeBackIn' }],
    [27, { kind: 'ask', gapDays: 27, defaultChoice: 'easeBackIn' }],
    [28, { kind: 'rewind', gapDays: 28 }],
  ])('after %i days is %o', (gapDays, expected) => {
    expect(longBreakOf(gapDays)).toEqual(expected);
  });
});
