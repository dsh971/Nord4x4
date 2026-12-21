import { CASUAL_EFFORTS } from '../../profile/profile';
import { timedSegment } from '../../session/sessionBuilders';
import {
  plannedLengthMs,
  type SessionPlan,
  type SteadySegment,
  type TimedSegment,
} from '../../session/sessionPlan';
import { MINUTE } from '../../time';
import { planCasualRow, type CasualEffortSpecs } from '../planCasualRow';

const SPECS: CasualEffortSpecs = {
  easy: {
    zone: { lowPercentOfMax: 50, highPercentOfMax: 60 },
    rate: { strokesPerMinute: 19, strokeRateRange: { low: 18, high: 20 } },
    scene: 'easy',
  },
  intermediate: {
    zone: { lowPercentOfMax: 60, highPercentOfMax: 70 },
    rate: { strokesPerMinute: 21, strokeRateRange: { low: 20, high: 22 } },
    scene: 'swell',
  },
  hard: {
    zone: { lowPercentOfMax: 70, highPercentOfMax: 80 },
    rate: { strokesPerMinute: 23, strokeRateRange: { low: 22, high: 24 } },
    scene: 'rough',
  },
};

const timed = (plan: SessionPlan): readonly TimedSegment[] =>
  plan.segments.flatMap((segment) => (segment.type === 'open' ? [] : [segment]));

describe('planCasualRow', () => {
  it('warms up 5′ on calm water, rows the effort for the rest, then cools down 5′', () => {
    const plan = planCasualRow('intermediate', 30, 'hr', SPECS);
    expect(
      timed(plan).map((segment) => [
        segment.type,
        segment.durationMs / MINUTE,
        segment.scene,
        segment.targetZone,
      ]),
    ).toEqual([
      ['warmUp', 5, 'easy', null],
      ['steady', 20, 'swell', { lowPercentOfMax: 60, highPercentOfMax: 70 }],
      ['coolDown', 5, 'easy', null],
    ]);
    expect(plannedLengthMs(plan)).toBe(30 * MINUTE);
    expect(plan.coachingMode).toBe('hr');
  });

  it('rows the effort’s block at its drum rate and coaches it at the effort picked', () => {
    const [, block] = timed(planCasualRow('hard', 20, 'effort', SPECS));
    expect(block).toMatchObject({ strokesPerMinute: 23, strokeRateRange: { low: 22, high: 24 } });
    expect(
      CASUAL_EFFORTS.map((effort) => timed(planCasualRow(effort, 30, 'hr', SPECS))[1]?.effortLevel),
    ).toEqual(['easy', 'intermediate', 'hard']);
  });

  // The proof is the typecheck (`tsc` covers tests): each @ts-expect-error fails the build if its
  // line ever compiles, and the steady block fails it if it ever stops compiling.
  it('lets only a steady block carry an effort level, so a push or warm-up can never claim Hard', () => {
    const steady: SteadySegment = { ...timedSegment('steady', MINUTE), effortLevel: 'hard' };
    // @ts-expect-error A push can't carry an effort level.
    const push: TimedSegment = { ...timedSegment('push', MINUTE), effortLevel: 'hard' };
    // @ts-expect-error A warm-up can't either.
    const warmUp: TimedSegment = { ...timedSegment('warmUp', MINUTE), effortLevel: 'hard' };
    expect([steady.type, push.type, warmUp.type]).toEqual(['steady', 'push', 'warmUp']);
  });

  it.each<[string, () => SessionPlan, RegExp]>([
    [
      'an unknown effort',
      () => planCasualRow('brutal' as never, 30, 'hr', SPECS),
      /effort "brutal"/,
    ],
    ['a length off the list', () => planCasualRow('easy', 25 as never, 'hr', SPECS), /length 25/],
  ])('refuses %s rather than default it', (_case, plan, message) => {
    expect(plan).toThrow(message);
  });
});
