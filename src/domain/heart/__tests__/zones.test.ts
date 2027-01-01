import { bpmBandOf, estimateMaxHeartRate, highestMaxReaching } from '../zones';

describe('zones', () => {
  it('estimates 184 at age 34 and gives its zones in bpm (R4)', () => {
    const max = estimateMaxHeartRate(34);
    expect(max).toBe(184);
    expect(bpmBandOf({ lowPercentOfMax: 60, highPercentOfMax: 70 }, max)).toEqual({
      lowBpm: 110,
      highBpm: 129,
    });
    expect(bpmBandOf({ lowPercentOfMax: 70, highPercentOfMax: 80 }, max)).toEqual({
      lowBpm: 129,
      highBpm: 147,
    });
    expect(bpmBandOf({ lowPercentOfMax: 80, highPercentOfMax: 85 }, max)).toEqual({
      lowBpm: 147,
      highBpm: 156,
    });
  });

  it('gives the highest max at which a bpm still reaches a rounded zone edge', () => {
    // 85% of 177 is 150.45, shown as 150; 85% of 178 is 151.3, shown as 151.
    expect(highestMaxReaching(150, 85)).toBe(177);
    for (const percent of [60, 70, 80, 85, 90]) {
      for (let max = 100; max <= 230; max += 1) {
        const zone = { lowPercentOfMax: percent, highPercentOfMax: 100 };
        const edge = bpmBandOf(zone, max).lowBpm;
        expect(highestMaxReaching(edge, percent)).toBeGreaterThanOrEqual(max);
        expect(highestMaxReaching(edge - 1, percent)).toBeLessThan(max);
      }
    }
  });

  it('refuses an age or max that is not a positive number', () => {
    expect(() => estimateMaxHeartRate(0)).toThrow('Age must be a positive number; got 0');
    expect(() => estimateMaxHeartRate(Number.NaN)).toThrow('Age must be a positive number');
    expect(() => highestMaxReaching(150, 0)).toThrow(
      'A zone edge must be a positive number; got 0',
    );
    expect(() => bpmBandOf({ lowPercentOfMax: 60, highPercentOfMax: 70 }, -1)).toThrow(
      'Max heart rate must be a positive number; got -1',
    );
  });
});
