import { planCasualRow } from '../../domain/casual/planCasualRow';
import { CASUAL_EFFORTS, CASUAL_LENGTHS } from '../../domain/profile/profile';
import { plannedLengthMs, validateSessionPlan } from '../../domain/session/sessionPlan';
import { MINUTE } from '../../domain/time';
import { CASUAL_EFFORT_SPECS } from '../efforts';

describe('the casual efforts (R57, R58)', () => {
  it('plans all 12 effort-and-length pairs as the hand-checked table, each one rowable', () => {
    const table = CASUAL_EFFORTS.flatMap((effort) =>
      CASUAL_LENGTHS.map((length) => {
        const plan = planCasualRow(effort, length, 'hr', CASUAL_EFFORT_SPECS);
        expect(() => validateSessionPlan(plan)).not.toThrow();
        const block = plan.segments[1];
        if (block?.type !== 'steady') throw new Error('No steady block');
        const zone = block.targetZone;
        return `${effort} ${length}: ${block.durationMs / MINUTE}′ at ${zone?.lowPercentOfMax}–${zone?.highPercentOfMax}%, ${block.strokesPerMinute} spm (${block.strokeRateRange.low}–${block.strokeRateRange.high}), ${block.scene}, coached ${block.effortLevel}, total ${(plannedLengthMs(plan) ?? NaN) / MINUTE}`;
      }),
    );
    expect(table).toEqual([
      'easy 20: 10′ at 60–70%, 20 spm (18–22), easy, coached easy, total 20',
      'easy 30: 20′ at 60–70%, 20 spm (18–22), easy, coached easy, total 30',
      'easy 45: 35′ at 60–70%, 20 spm (18–22), easy, coached easy, total 45',
      'easy 60: 50′ at 60–70%, 20 spm (18–22), easy, coached easy, total 60',
      'intermediate 20: 10′ at 70–80%, 22 spm (20–24), swell, coached intermediate, total 20',
      'intermediate 30: 20′ at 70–80%, 22 spm (20–24), swell, coached intermediate, total 30',
      'intermediate 45: 35′ at 70–80%, 22 spm (20–24), swell, coached intermediate, total 45',
      'intermediate 60: 50′ at 70–80%, 22 spm (20–24), swell, coached intermediate, total 60',
      'hard 20: 10′ at 80–85%, 24 spm (22–26), rough, coached hard, total 20',
      'hard 30: 20′ at 80–85%, 24 spm (22–26), rough, coached hard, total 30',
      'hard 45: 35′ at 80–85%, 24 spm (22–26), rough, coached hard, total 45',
      'hard 60: 50′ at 80–85%, 24 spm (22–26), rough, coached hard, total 60',
    ]);
  });

  it('keeps an Easy row on calm water throughout', () => {
    const plan = planCasualRow('easy', 60, 'hr', CASUAL_EFFORT_SPECS);
    expect(new Set(plan.segments.map((segment) => segment.scene))).toEqual(new Set(['easy']));
  });
});
