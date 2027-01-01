import type { HeartRateSample } from '../../rows/rowRecord';
import { timedSegment } from '../../session/sessionBuilders';
import type { SessionPlan } from '../../session/sessionPlan';
import { MINUTE, SECOND } from '../../time';
import { judgedPartOf, judgeHardSession, scorePushes } from '../scoring';
import { bpmBandOf } from '../zones';

const ZONE_85_90 = { lowPercentOfMax: 85, highPercentOfMax: 90 };
const ZONE_80_85 = { lowPercentOfMax: 80, highPercentOfMax: 85 };
const MAX = 184; // 156–166 bpm in the 85–90% zone

// Warm-up 0:00–1:00, a 4′ push 1:00–5:00, rest, a 3′ push 8:00–11:00, rest, a 2′ push 12:00–14:00.
const PLAN: SessionPlan = {
  segments: [
    timedSegment('warmUp', MINUTE),
    timedSegment('push', 4 * MINUTE, ZONE_85_90),
    timedSegment('rest', 3 * MINUTE),
    timedSegment('push', 3 * MINUTE, ZONE_85_90),
    timedSegment('rest', MINUTE),
    timedSegment('push', 2 * MINUTE, ZONE_85_90),
  ],
  getSeatedHoldMs: 0,
  coachingMode: 'hr',
};

/** One sample a second from `fromS` up to, not including, `toS`. */
function everySecond(fromS: number, toS: number, bpm: number): HeartRateSample[] {
  return Array.from({ length: toS - fromS }, (_, index) => ({
    atMs: (fromS + index) * SECOND,
    bpm,
  }));
}

// Push 1 reaches the zone at 0:50 (AE1). Push 2's judged half: 30 s under, 30 s over, 30 s in.
const FIXTURE: HeartRateSample[] = [
  ...everySecond(0, 110, 140),
  ...everySecond(110, 300, 160),
  ...everySecond(300, 480, 120),
  ...everySecond(480, 600, 150),
  ...everySecond(600, 630, 170),
  ...everySecond(630, 660, 160),
  ...everySecond(660, 840, 120),
];

describe('judgedPartOf', () => {
  it('judges the last 3 minutes from 4 minutes, the last half from 3, and nothing under 3 (R35)', () => {
    expect(judgedPartOf(4 * MINUTE)).toEqual({ fromMs: MINUTE });
    expect(judgedPartOf(5 * MINUTE)).toEqual({ fromMs: 2 * MINUTE });
    expect(judgedPartOf(3 * MINUTE)).toEqual({ fromMs: 90 * SECOND });
    expect(judgedPartOf(3 * MINUTE - 1)).toBeNull();
  });
});

describe('scorePushes', () => {
  it('scores the hand-computed fixture session', () => {
    expect(scorePushes(PLAN, FIXTURE, MAX)).toEqual([
      // AE1: judged from 1:00 into the push, all in zone; the ramp before isn't a miss.
      {
        kind: 'scored',
        pushIndex: 0,
        judgedMs: 3 * MINUTE,
        readingMs: 3 * MINUTE,
        inZoneMs: 3 * MINUTE,
        reachedZoneMs: 3 * MINUTE,
      },
      {
        kind: 'scored',
        pushIndex: 1,
        judgedMs: 90 * SECOND,
        readingMs: 90 * SECOND,
        inZoneMs: 30 * SECOND,
        reachedZoneMs: 60 * SECOND,
      },
      { kind: 'notScored', pushIndex: 2 },
    ]);
  });

  it('counts a gap of more than 5 s between readings as no reading, not out of zone', () => {
    const withGap = FIXTURE.filter(({ atMs }) => atMs < 200 * SECOND || atMs >= 220 * SECOND);
    const [first] = scorePushes(PLAN, withGap, MAX);
    // The reading at 3:19 has no next one within 5 s, so 3:19–3:40 is 21 s with no reading.
    expect(first).toMatchObject({ readingMs: 159 * SECOND, inZoneMs: 159 * SECOND });
  });

  it('scores a row with no samples as no reading', () => {
    expect(scorePushes(PLAN, [], MAX)[0]).toMatchObject({ readingMs: 0, inZoneMs: 0 });
  });
});

describe('judgeHardSession', () => {
  function impliedMaxOf(samples: readonly HeartRateSample[]): number | null {
    const result = judgeHardSession(PLAN, samples, MAX);
    return result.kind === 'judged' ? result.impliedMaxHeartRate : null;
  }

  it('passes the fixture, whose time-weighted judged median of 160 implies a max of 188', () => {
    expect(impliedMaxOf(FIXTURE)).toBe(188);
  });

  it('implies a max below the current one exactly when less than half the time reaches the zone', () => {
    expect(impliedMaxOf(everySecond(0, 840, 140))).toBe(165);
    // Exactly half the judged reading time at 160, the rest at 140: not a miss at 184.
    const half = [
      ...everySecond(0, 210, 140),
      ...everySecond(210, 615, 160),
      ...everySecond(615, 840, 140),
    ];
    expect(impliedMaxOf(half)).toBe(188);
  });

  it('weights readings by how long they hold, not by how many there are', () => {
    // Push 1's judged 3 minutes: 100 readings of 140 in its first 100 s, then one 160 every 4 s.
    const samples = [
      ...everySecond(120, 220, 140),
      ...Array.from({ length: 20 }, (_, index) => ({ atMs: (220 + index * 4) * SECOND, bpm: 160 })),
      ...everySecond(570, 600, 160),
    ];
    expect(impliedMaxOf(samples)).toBe(188);
  });

  it('never calls a session a miss when its readings sit on the lower edge the gauge shows', () => {
    for (let max = 140; max <= 215; max += 1) {
      const edge = bpmBandOf(ZONE_85_90, max).lowBpm;
      const onEdge = judgeHardSession(PLAN, everySecond(0, 840, edge), max);
      const justUnder = judgeHardSession(PLAN, everySecond(0, 840, edge - 1), max);
      expect(onEdge.kind === 'judged' && onEdge.impliedMaxHeartRate >= max).toBe(true);
      expect(justUnder.kind === 'judged' && justUnder.impliedMaxHeartRate < max).toBe(true);
    }
  });

  it('agrees with the push score at every max, on mixed readings across two zones', () => {
    const twoZones: SessionPlan = {
      ...PLAN,
      segments: [
        timedSegment('warmUp', MINUTE),
        timedSegment('push', 4 * MINUTE, ZONE_85_90),
        timedSegment('rest', 3 * MINUTE),
        timedSegment('push', 3 * MINUTE, ZONE_80_85),
      ],
    };
    const outcomes = new Set<boolean>();
    for (let max = 140; max <= 215; max += 1) {
      let readingMs = 0;
      let reachedZoneMs = 0;
      for (const score of scorePushes(twoZones, FIXTURE, max)) {
        if (score.kind === 'scored') {
          readingMs += score.readingMs;
          reachedZoneMs += score.reachedZoneMs;
        }
      }
      const result = judgeHardSession(twoZones, FIXTURE, max);
      const isMiss = result.kind === 'judged' && result.impliedMaxHeartRate < max;
      expect({ max, isMiss }).toEqual({ max, isMiss: reachedZoneMs * 2 < readingMs });
      outcomes.add(isMiss);
    }
    expect(outcomes).toEqual(new Set([true, false]));
  });

  it('counts readings of 0 or far above max as no reading, so a strap glitch neither misses nor passes', () => {
    // Push 1's judged 3′ (2:00–5:00) and push 2's judged 90 s (9:30–11:00).
    expect(judgeHardSession(PLAN, everySecond(0, 840, 0), MAX)).toEqual({ kind: 'notJudged' });
    // 140 (a miss) for 80 s, then 240 for 100 s: without the glitch, too few readings to judge.
    const glitchy = [...everySecond(120, 200, 140), ...everySecond(200, 300, 240)];
    expect(judgeHardSession(PLAN, glitchy, MAX)).toEqual({ kind: 'notJudged' });
  });

  it('judges nothing from a row coached by effort', () => {
    expect(judgeHardSession({ ...PLAN, coachingMode: 'effort' }, FIXTURE, MAX)).toEqual({
      kind: 'notJudged',
    });
  });

  it('judges nothing from a row without a strap, or with readings over less than half its pushes', () => {
    expect(judgeHardSession(PLAN, [], MAX)).toEqual({ kind: 'notJudged' });
    // 270 s of judged push time; 134 s of readings is under half, 135 s is half.
    expect(judgeHardSession(PLAN, everySecond(120, 255, 140), MAX)).toEqual({ kind: 'notJudged' });
    expect(impliedMaxOf(everySecond(120, 256, 140))).toBe(165);
  });
});
