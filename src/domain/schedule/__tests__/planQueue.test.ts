import { BEGINNER_VOYAGE } from '../../../content/voyages/beginner';
import type { LocalDay } from '../../rows/localDay';
import { addDays } from '../calendar';
import { replayVoyage, type HistoryEvent } from '../planQueue';

const SAT = '2026-01-03';
const plan = (day: LocalDay, sessionIndex: number): HistoryEvent => ({
  kind: 'row',
  atMs: Date.parse(`${day}T12:00:00Z`),
  day,
  row: { kind: 'voyage', sessionIndex },
  outcome: 'completed',
});

function queueOn(today: LocalDay, events: readonly HistoryEvent[]): readonly number[] {
  const replayed = replayVoyage(
    BEGINNER_VOYAGE,
    { startDay: SAT, startPath: 'fourByFour', events },
    today,
  );
  if (replayed.path !== 'fourByFour') throw new Error('Expected the 4x4 path');
  return replayed.plan.queue;
}

describe('the plan queue (R21, R60)', () => {
  it('builds the exact queue after easing back in, then a rewind, with no session skipped or twice', () => {
    const toWeekThree = Array.from({ length: 7 }, (_, index) => plan(addDays(SAT, index), index));
    const eased: HistoryEvent[] = [
      ...toWeekThree,
      {
        kind: 'resume',
        atMs: Date.parse('2026-01-17T11:00:00Z'),
        day: '2026-01-17',
        choice: 'easeBackIn',
      },
      plan('2026-01-17', 3),
    ];
    // Back on Jan 17 after 8 days at week 3's hard session (7): week 2 (3, 4, 5) comes first, then 7 on.
    const later = (from: number) => Array.from({ length: 23 - from }, (_, offset) => from + offset);
    expect(queueOn('2026-01-17', eased)).toEqual([4, 5, ...later(7)]);
    // 34 days on, the rewind counts from the rower's place, session 7 in week 3, not from the repeat
    // just rowed: weeks 1 and 2 again, and week 3's easy row 6, which was rowed before 7.
    expect(queueOn('2026-02-20', eased)).toEqual([0, 1, 2, 3, 4, 5, 6, ...later(7)]);
  });
});
