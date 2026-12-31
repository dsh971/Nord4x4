import type { HeartRateSample } from '../../rows/rowRecord';
import { timedSegment } from '../../session/sessionBuilders';
import type { SessionPlan } from '../../session/sessionPlan';
import { MINUTE, SECOND } from '../../time';
import { reviewSession, type MaxHeartRateHistoryEntry } from '../maxHr';

const MAX = 184;

function everySecond(fromS: number, toS: number, bpm: number): HeartRateSample[] {
  return Array.from({ length: toS - fromS }, (_, index) => ({
    atMs: (fromS + index) * SECOND,
    bpm,
  }));
}

function row(...parts: HeartRateSample[][]): HeartRateSample[] {
  return parts.flat().sort((a, b) => a.atMs - b.atMs);
}

// An easy row coached by bpm: it has no push, so it can only ever suggest a raise.
const EASY_ROW: SessionPlan = {
  segments: [timedSegment('easy', 5 * MINUTE)],
  getSeatedHoldMs: 0,
  coachingMode: 'hr',
};

// A 1′ warm-up, then a 4′ push at 85–90% judged on its last 3′.
const HARD_ROW: SessionPlan = {
  segments: [
    timedSegment('warmUp', MINUTE),
    timedSegment('push', 4 * MINUTE, { lowPercentOfMax: 85, highPercentOfMax: 90 }),
  ],
  getSeatedHoldMs: 0,
  coachingMode: 'hr',
};

// 150 bpm reaches 85% of max up to 177, so this push misses at 184.
const MISSED_PUSH = everySecond(0, 300, 150);

function raiseFrom(samples: HeartRateSample[], max = MAX) {
  return reviewSession(EASY_ROW, samples, [], max).proposal;
}

function judged(impliedMaxHeartRate: number): MaxHeartRateHistoryEntry {
  return { kind: 'judged', impliedMaxHeartRate };
}

const NOT_JUDGED: MaxHeartRateHistoryEntry = { kind: 'notJudged' };
const RESET: MaxHeartRateHistoryEntry = { kind: 'reset' };

function proposalAfter(history: MaxHeartRateHistoryEntry[], samples = MISSED_PUSH) {
  return reviewSession(HARD_ROW, samples, history, MAX).proposal;
}

describe('reviewSession: raising max', () => {
  it('ignores a 3-second spike to 195', () => {
    expect(
      raiseFrom(row(everySecond(0, 20, 150), everySecond(20, 23, 195), everySecond(23, 60, 150))),
    ).toBeNull();
  });

  it('proposes 190 after a sustained 190 from any row, and needs a full 5 s (R37)', () => {
    const held = (seconds: number) =>
      raiseFrom(
        row(
          everySecond(0, 20, 150),
          everySecond(20, 20 + seconds, 190),
          everySecond(20 + seconds, 60, 150),
        ),
      );
    expect(held(10)).toEqual({ kind: 'raise', bpm: 190 });
    expect(held(4)).toBeNull();
    expect(held(5)).toEqual({ kind: 'raise', bpm: 190 });
  });

  it('proposes the highest rate held, not a brief peak inside it', () => {
    const samples = row(
      everySecond(0, 20, 150),
      everySecond(20, 24, 190),
      everySecond(24, 26, 200),
      everySecond(26, 30, 190),
      everySecond(30, 60, 150),
    );
    expect(raiseFrom(samples)).toEqual({ kind: 'raise', bpm: 190 });
  });

  it('caps a raise at 20 bpm above max, and a glitch past the cap breaks a run', () => {
    expect(raiseFrom(row(everySecond(0, 10, 240), everySecond(10, 60, 150)))).toBeNull();
    expect(raiseFrom(row(everySecond(0, 10, 204), everySecond(10, 60, 150)))).toEqual({
      kind: 'raise',
      bpm: 204,
    });
    expect(raiseFrom(row(everySecond(0, 10, 205), everySecond(10, 60, 150)))).toBeNull();
    const glitchInside = row(
      everySecond(0, 3, 190),
      everySecond(3, 6, 240),
      everySecond(6, 9, 190),
      everySecond(9, 60, 150),
    );
    expect(raiseFrom(glitchInside)).toBeNull();
  });

  it('needs two readings, and a repeated reading at the same moment counts once', () => {
    expect(
      raiseFrom([
        { atMs: 0, bpm: 190 },
        { atMs: 5 * SECOND, bpm: 150 },
      ]),
    ).toBeNull();
    const repeated = [
      { atMs: 0, bpm: 190 },
      { atMs: 0, bpm: 190 },
      { atMs: 5 * SECOND, bpm: 150 },
    ];
    expect(raiseFrom(repeated)).toBeNull();
    const twoReadings = [
      { atMs: 0, bpm: 190 },
      { atMs: 4 * SECOND, bpm: 190 },
      { atMs: 5 * SECOND, bpm: 150 },
    ];
    expect(raiseFrom(twoReadings)).toEqual({ kind: 'raise', bpm: 190 });
  });

  it('does not join readings across a gap of more than 5 s, and proposes nothing at or below max', () => {
    const split = row(everySecond(0, 3, 190), everySecond(9, 12, 190), everySecond(12, 20, 150));
    expect(raiseFrom(split)).toBeNull();
    expect(raiseFrom(everySecond(0, 60, 184))).toBeNull();
  });
});

describe('reviewSession: lowering max', () => {
  it('judges the session and proposes the gentlest implied max on the third miss (AE19)', () => {
    expect(reviewSession(HARD_ROW, MISSED_PUSH, [judged(170), judged(176)], MAX)).toEqual({
      result: { kind: 'judged', impliedMaxHeartRate: 177 },
      proposal: { kind: 'lower', bpm: 177 },
    });
  });

  it('needs three misses in a row', () => {
    expect(proposalAfter([judged(170)])).toBeNull();
    expect(proposalAfter([judged(170), judged(190)])).toBeNull();
    expect(proposalAfter([judged(190), judged(170), judged(171)])).toEqual({
      kind: 'lower',
      bpm: 177,
    });
  });

  it('counts a session as a miss only when its implied max is below the current one', () => {
    expect(proposalAfter([judged(184), judged(180)])).toBeNull();
    expect(proposalAfter([judged(183), judged(180)])).toEqual({ kind: 'lower', bpm: 183 });
  });

  it('skips unjudged sessions, and an unjudged session suggests nothing itself', () => {
    expect(proposalAfter([judged(170), NOT_JUDGED, judged(171), NOT_JUDGED])).toEqual({
      kind: 'lower',
      bpm: 177,
    });
    expect(proposalAfter([judged(170), judged(171), judged(172)], [])).toBeNull();
  });

  it('only counts sessions after the last reset, so a max that comes back starts afresh', () => {
    expect(proposalAfter([judged(170), judged(171), RESET])).toBeNull();
    expect(proposalAfter([judged(170), RESET, judged(171), judged(172)])).toEqual({
      kind: 'lower',
      bpm: 177,
    });
  });

  it('lowers at most 20 bpm at a time, so a strap reading low cannot wreck every zone', () => {
    // 100 bpm reaches 85% of max up to 118.
    expect(proposalAfter([judged(118), judged(117)], everySecond(0, 300, 100))).toEqual({
      kind: 'lower',
      bpm: 164,
    });
  });

  it('suggests the raise, not the lowering, when a session gives grounds for both', () => {
    const missedPushAfterA190 = row(everySecond(0, 10, 190), everySecond(10, 300, 150));
    expect(proposalAfter([judged(170), judged(171)], missedPushAfterA190)).toEqual({
      kind: 'raise',
      bpm: 190,
    });
  });
});

describe('reviewSession: rows coached by effort', () => {
  it('suggests nothing, such as with heart-rate medication (R30)', () => {
    const byEffort: SessionPlan = { ...HARD_ROW, coachingMode: 'effort' };
    const missedPushAfterA190 = row(everySecond(0, 10, 190), everySecond(10, 300, 150));
    expect(reviewSession(byEffort, missedPushAfterA190, [judged(170), judged(171)], MAX)).toEqual({
      result: { kind: 'notJudged' },
      proposal: null,
    });
    expect(
      reviewSession(byEffort, MISSED_PUSH, [judged(170), judged(171)], MAX).proposal,
    ).toBeNull();
  });
});
