import { MINUTE, SECOND } from '../../time';
import { zoneStateOf, type ZoneMoment } from '../zoneState';

const TARGET = { lowBpm: 156, highBpm: 166 };

function pushMoment(overrides: Partial<ZoneMoment>): ZoneMoment {
  return {
    segmentType: 'push',
    segmentMs: 4 * MINUTE,
    intoSegmentMs: 2 * MINUTE,
    bpm: 150,
    target: TARGET,
    isMaxEstimated: false,
    isGlowing: false,
    ...overrides,
  };
}

describe('zoneStateOf', () => {
  it('shows no chip below the zone 45 s into a push, and Build at 2:00 with a known max (R50)', () => {
    expect(zoneStateOf(pushMoment({ intoSegmentMs: 45 * SECOND }))).toBeNull();
    expect(zoneStateOf(pushMoment({ intoSegmentMs: 90 * SECOND - 1 }))).toBeNull();
    expect(zoneStateOf(pushMoment({ intoSegmentMs: 90 * SECOND }))).toBe('build');
    expect(zoneStateOf(pushMoment({}))).toBe('build');
  });

  it('never shows Build with an estimated max, or in a push under 3 minutes', () => {
    expect(zoneStateOf(pushMoment({ isMaxEstimated: true }))).toBeNull();
    expect(zoneStateOf(pushMoment({ segmentMs: 3 * MINUTE - 1 }))).toBeNull();
    expect(zoneStateOf(pushMoment({ segmentMs: 3 * MINUTE }))).toBe('build');
  });

  it('shows In zone on both edges, nothing above, and Ease off whenever the glow is on (R36)', () => {
    expect(zoneStateOf(pushMoment({ bpm: 156 }))).toBe('inZone');
    expect(zoneStateOf(pushMoment({ bpm: 166 }))).toBe('inZone');
    expect(zoneStateOf(pushMoment({ bpm: 167 }))).toBeNull();
    expect(zoneStateOf(pushMoment({ bpm: 120, isGlowing: true }))).toBe('easeOff');
  });

  it('shows Recovering in a rest, and nothing where there is no target', () => {
    expect(zoneStateOf(pushMoment({ segmentType: 'rest', target: null }))).toBe('recovering');
    expect(
      zoneStateOf(pushMoment({ segmentType: 'open', segmentMs: null, target: null })),
    ).toBeNull();
  });
});
