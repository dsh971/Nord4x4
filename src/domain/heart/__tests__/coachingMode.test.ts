import { coachingModeFor, type CoachedRow, type CoachingInputs } from '../coachingMode';

const beginnerWeek = (week: number): CoachedRow => ({ kind: 'voyage', level: 'beginner', week });
const CASUAL: CoachedRow = { kind: 'casual' };

const TRUSTED: CoachingInputs = {
  maxHeartRate: { source: 'known', bpm: 184 },
  takesHeartRateMedication: false,
  hasStrap: true,
  row: beginnerWeek(5),
};

describe('coachingModeFor', () => {
  it('coaches by bpm with a strap, a known max, no medication and week 5 or later', () => {
    expect(coachingModeFor(TRUSTED)).toBe('hr');
    expect(coachingModeFor({ ...TRUSTED, row: beginnerWeek(8) })).toBe('hr');
  });

  it('coaches by effort with no strap (AE7)', () => {
    expect(coachingModeFor({ ...TRUSTED, hasStrap: false })).toBe('effort');
  });

  it('coaches by effort with medication, or before the question is answered (AE13, R5)', () => {
    expect(coachingModeFor({ ...TRUSTED, takesHeartRateMedication: true })).toBe('effort');
    expect(coachingModeFor({ ...TRUSTED, takesHeartRateMedication: null })).toBe('effort');
    expect(coachingModeFor({ ...TRUSTED, takesHeartRateMedication: true, row: CASUAL })).toBe(
      'effort',
    );
  });

  it('coaches by effort with a max estimated from age (R30, KTD21)', () => {
    expect(
      coachingModeFor({ ...TRUSTED, maxHeartRate: { source: 'age', age: 34, bpm: 184 } }),
    ).toBe('effort');
  });

  it('coaches by effort in weeks 1–4 of the Beginner voyage, and by bpm on a casual row (R57)', () => {
    expect(coachingModeFor({ ...TRUSTED, row: beginnerWeek(1) })).toBe('effort');
    expect(coachingModeFor({ ...TRUSTED, row: beginnerWeek(4) })).toBe('effort');
    expect(coachingModeFor({ ...TRUSTED, row: CASUAL })).toBe('hr');
  });

  it('keeps the week 1–4 rule to the Beginner voyage', () => {
    expect(
      coachingModeFor({ ...TRUSTED, row: { kind: 'voyage', level: 'intermediate', week: 2 } }),
    ).toBe('hr');
  });
});
