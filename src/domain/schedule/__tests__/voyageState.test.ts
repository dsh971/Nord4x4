import { BEGINNER_VOYAGE } from '../../../content/voyages/beginner';
import type { CasualEffort, CasualLength, RowingPath, Weekday } from '../../profile/profile';
import type { VoyageEntry } from '../../program/voyage';
import type { RowIdentity } from '../../rows/rowRecord';
import type { RowOutcome } from '../../session/outcome';
import type { LocalDay } from '../../rows/localDay';
import { addDays, weekdayOf } from '../calendar';
import type { ResumeChoice } from '../longBreak';
import type { HistoryEvent } from '../planQueue';
import {
  voyageState,
  type LongBreakPrompt,
  type PlanToday,
  type ScheduleSettings,
  type VoyageState,
} from '../voyageState';

// Saturday 3 January 2026; Monday is the 5th.
const SAT = '2026-01-03';
const MON_WED_SAT: readonly Weekday[] = [1, 3, 6];
const SETTINGS: ScheduleSettings = { rowingDays: MON_WED_SAT, warningAcknowledgedDay: SAT };

// Events happen at noon UTC on their day, plus `minute` minutes, so a test can order a day's events.
const at = (day: LocalDay, minute = 0) => Date.parse(`${day}T12:00:00Z`) + minute * 60_000;
const rowEvent = (
  day: LocalDay,
  row: RowIdentity,
  outcome: RowOutcome,
  minute = 0,
): HistoryEvent => ({
  kind: 'row',
  atMs: at(day, minute),
  day,
  row,
  outcome,
});
const plan = (day: LocalDay, sessionIndex: number, outcome: RowOutcome = 'completed', minute = 0) =>
  rowEvent(day, { kind: 'voyage', sessionIndex }, outcome, minute);
const casual = (
  day: LocalDay,
  effort: CasualEffort = 'easy',
  length: CasualLength = 20,
  outcome: RowOutcome = 'completed',
) => rowEvent(day, { kind: 'casual', effort, length }, outcome);
const free = (day: LocalDay) => rowEvent(day, { kind: 'free' }, 'completed');
const resume = (day: LocalDay, choice: ResumeChoice, minute = -60): HistoryEvent => ({
  kind: 'resume',
  atMs: at(day, minute),
  day,
  choice,
});
const switchTo = (day: LocalDay, to: RowingPath, minute = 0): HistoryEvent => ({
  kind: 'switchPath',
  atMs: at(day, minute),
  day,
  to,
});

// Sessions `from` to `to` completed one a day from `day`.
const completedRun = (day: LocalDay, from: number, to: number): HistoryEvent[] =>
  Array.from({ length: to - from + 1 }, (_, offset) => plan(addDays(day, offset), from + offset));

function stateOn(
  today: LocalDay,
  events: readonly HistoryEvent[],
  options: {
    startDay?: LocalDay;
    startPath?: RowingPath;
    settings?: ScheduleSettings;
    voyage?: readonly VoyageEntry[];
  } = {},
): VoyageState {
  return voyageState(
    options.voyage ?? BEGINNER_VOYAGE,
    { startDay: options.startDay ?? SAT, startPath: options.startPath ?? 'fourByFour', events },
    options.settings ?? SETTINGS,
    today,
  );
}

function planOn(...args: Parameters<typeof stateOn>): PlanToday {
  const state = stateOn(...args);
  if (state.path !== 'fourByFour' || state.stage !== 'underway') {
    throw new Error(`Expected a 4x4 voyage underway, got ${state.path} at ${state.stage}`);
  }
  return state.plan;
}

const firstOfWeek = (week: number) => BEGINNER_VOYAGE.findIndex((entry) => entry.week === week);

describe('the next session on the 4x4 path (R9, R21, R49)', () => {
  it('AE17: onboarded on a Tuesday, "Row it now" offers session 1, it moves the ship, and Wednesday shows session 2', () => {
    const tuesday = '2026-01-06';
    const options = { startDay: tuesday };
    expect(planOn(tuesday, [], options)).toMatchObject({
      isRowingDay: false,
      waitingSinceDay: null,
      today: { kind: 'session', sessionIndex: 0 },
    });
    expect(stateOn('2026-01-07', [plan(tuesday, 0)], options)).toMatchObject({
      stops: 1,
      plan: { isRowingDay: true, today: { kind: 'session', sessionIndex: 1 } },
    });
  });

  it('AE5: a missed Wednesday easy row waits for Saturday, nothing doubles up, and the ship hasn’t moved', () => {
    const rows = [plan(SAT, 0), plan('2026-01-05', 1)];
    expect(stateOn('2026-01-10', rows)).toMatchObject({
      stops: 2,
      plan: { waitingSessionIndex: 2, waitingSinceDay: '2026-01-07', today: { sessionIndex: 2 } },
    });
    expect(BEGINNER_VOYAGE[2]?.kind).toBe('easy');
    expect(stateOn('2026-01-12', [...rows, plan('2026-01-10', 2)])).toMatchObject({
      stops: 3,
      plan: { waitingSessionIndex: 3, waitingSinceDay: null },
    });
  });

  it('AE6: after a hard session Monday, a waiting hard session Tuesday gives way to the next easy row, then follows it', () => {
    const rows = [plan(SAT, 0), plan('2026-01-05', 1, 'partlyRowed')];
    expect(planOn('2026-01-06', rows)).toMatchObject({
      waitingSessionIndex: 1,
      today: { kind: 'session', sessionIndex: 2, isSwappedForSpacing: true },
    });
    expect(planOn('2026-01-07', [...rows, plan('2026-01-06', 2)])).toMatchObject({
      waitingSessionIndex: 1,
      today: { kind: 'session', sessionIndex: 1, isSwappedForSpacing: false },
    });
  });

  it('swaps in the benchmark when it’s the only session left that isn’t hard', () => {
    const rows = [...completedRun(SAT, 0, 20), plan(addDays(SAT, 21), 21, 'partlyRowed')];
    expect(BEGINNER_VOYAGE[22]?.kind).toBe('benchmark');
    expect(planOn(addDays(SAT, 22), rows).today).toEqual({
      kind: 'session',
      sessionIndex: 22,
      isSwappedForSpacing: true,
    });
  });

  it('suggests rest or Row freely when only hard sessions are left after yesterday’s hard session', () => {
    const hard = BEGINNER_VOYAGE[1];
    if (hard === undefined) throw new Error('No hard session');
    const allHard = [hard, hard];
    const rows = [plan(SAT, 0, 'partlyRowed')];
    expect(planOn(addDays(SAT, 1), rows, { voyage: allHard }).today).toEqual({ kind: 'rest' });
  });

  it('offers no second plan session the day one was completed, but lets a Partly rowed one be tried again', () => {
    expect(planOn(SAT, [plan(SAT, 0)]).today).toEqual({ kind: 'rowedToday' });
    expect(planOn(SAT, [plan(SAT, 0, 'partlyRowed')]).today).toMatchObject({
      kind: 'session',
      sessionIndex: 0,
    });
  });

  it('refuses a hard session the day after a completed hard one', () => {
    const hard = BEGINNER_VOYAGE[1];
    if (hard === undefined) throw new Error('No hard session');
    const rows = [plan(SAT, 0), plan(addDays(SAT, 1), 1)];
    expect(() => stateOn(addDays(SAT, 1), rows, { voyage: [hard, hard, hard] })).toThrow(
      "Session 1 was rowed on 2026-01-04 but wasn't offered",
    );
  });

  it('refuses a history that can’t happen: a session home didn’t offer, two in a day, a row on the wrong path', () => {
    expect(() => stateOn('2026-01-05', [plan(SAT, 0), plan('2026-01-04', 0)])).toThrow(
      "Session 0 was rowed on 2026-01-04 but wasn't offered",
    );
    expect(() => stateOn('2026-01-05', [plan(SAT, 0), plan(SAT, 5, 'partlyRowed', 30)])).toThrow(
      "Session 5 was rowed on 2026-01-03 but wasn't offered",
    );
    expect(() => stateOn('2026-01-05', [plan(SAT, 0), plan(SAT, 1, 'completed', 30)])).toThrow(
      'A second plan session was completed on 2026-01-03',
    );
    expect(() => stateOn(SAT, [plan(SAT, 0)], { startPath: 'casual' })).toThrow(
      'A voyage row on 2026-01-03 was saved on the casual path',
    );
    expect(() => stateOn(SAT, [casual(SAT)])).toThrow(
      'A casual row on 2026-01-03 was saved on the fourByFour path',
    );
  });

  it('replays events in the order they happened, whatever order they’re listed in', () => {
    const rows = [plan('2026-01-05', 1), plan(SAT, 0)];
    expect(planOn('2026-01-06', rows).waitingSessionIndex).toBe(2);
  });

  it('takes today as the last row’s day when that’s later, after a clock or time-zone change', () => {
    expect(planOn(SAT, [plan('2026-01-04', 0)]).today).toEqual({ kind: 'rowedToday' });
  });

  it('counts the long-break gap from the latest completed day, even when a later row’s day is earlier', () => {
    const jan10 = '2026-01-10';
    // Flying west: a row started after the Jan 10 row has the local day Jan 9.
    const rows = [
      ...completedRun(SAT, 0, 5),
      plan(jan10, 6, 'completed', -600),
      plan('2026-01-09', 7, 'completed', 900),
    ];
    expect(planOn('2026-01-16', rows).longBreak).toBeNull();
    expect(planOn('2026-01-17', rows).longBreak).toMatchObject({ kind: 'ask', gapDays: 7 });
  });
});

describe('long breaks on the 4x4 path (R60)', () => {
  // Week 1 and the first easy row of week 2 done: session 4, week 2's hard session, waits.
  const weekOneDone = completedRun(SAT, 0, 3);
  const lastRowDay = addDays(SAT, 3);

  it('doesn’t ask how to resume before the plan’s first completed row, at the start or after switching to 4x4', () => {
    expect(planOn(addDays(SAT, 8), []).longBreak).toBeNull();
    expect(planOn(addDays(SAT, 30), [plan(SAT, 0, 'partlyRowed')]).longBreak).toBeNull();
    const switched = [casual(SAT), switchTo(addDays(SAT, 30), 'fourByFour')];
    expect(planOn(addDays(SAT, 30), switched, { startPath: 'casual' }).longBreak).toBeNull();
  });

  it('AE15: 8 days away asks, defaulting to "Pick up", and either answer leaves the ship in place', () => {
    const back = addDays(lastRowDay, 8);
    expect(stateOn(back, weekOneDone)).toMatchObject({
      stops: 4,
      plan: {
        waitingSessionIndex: 4,
        longBreak: { kind: 'ask', gapDays: 8, defaultChoice: 'pickUp' },
      },
    });
    expect(stateOn(back, [...weekOneDone, resume(back, 'pickUp')])).toMatchObject({
      stops: 4,
      plan: { waitingSessionIndex: 4, longBreak: null },
    });
    expect(stateOn(back, [...weekOneDone, resume(back, 'easeBackIn')])).toMatchObject({
      stops: 4,
      plan: { waitingSessionIndex: firstOfWeek(1), longBreak: null },
    });
  });

  it('puts the previous week first when easing back in, as real rows that move the ship and stretch the route', () => {
    const back = addDays(lastRowDay, 8);
    const events = [...weekOneDone, resume(back, 'easeBackIn')];
    expect(stateOn(back, events).routeLength).toBe(4 + 3 + 19);
    expect(stateOn(addDays(back, 1), [...events, plan(back, 0)])).toMatchObject({
      stops: 5,
      routeLength: 26,
      plan: { waitingSessionIndex: 1 },
    });
  });

  it('after 20 days shows the plan as "Ease back in" would row it, so a row without an answer rows what was shown', () => {
    const back = addDays(lastRowDay, 20);
    const shown = planOn(back, weekOneDone);
    expect(shown).toMatchObject({
      waitingSessionIndex: firstOfWeek(1),
      waitingSinceDay: null,
      today: { kind: 'session', sessionIndex: firstOfWeek(1) },
      longBreak: { kind: 'ask', gapDays: 20, defaultChoice: 'easeBackIn' },
    });
    expect(planOn(addDays(back, 1), [...weekOneDone, plan(back, firstOfWeek(1))])).toMatchObject({
      waitingSessionIndex: 1,
      longBreak: null,
    });
    expect(planOn(back, [...weekOneDone, resume(back, 'pickUp')]).waitingSessionIndex).toBe(4);
  });

  it('ignores an answer given after the day’s completed row, so it can’t answer a later break', () => {
    const back = addDays(lastRowDay, 8);
    const events = [...weekOneDone, plan(back, 4), resume(back, 'easeBackIn', 60)];
    const later = addDays(back, 10);
    expect(planOn(later, events)).toMatchObject({
      waitingSessionIndex: 5,
      longBreak: { kind: 'ask', gapDays: 10, defaultChoice: 'pickUp' },
    });
  });

  it('rewinds after 28 days without a completed row, even with a Partly rowed row in between', () => {
    const partlyBack = addDays(lastRowDay, 8);
    const events = [
      ...weekOneDone,
      resume(partlyBack, 'pickUp'),
      plan(partlyBack, 4, 'partlyRowed'),
    ];
    expect(planOn(addDays(partlyBack, 10), events).longBreak).toBeNull();
    expect(planOn(addDays(lastRowDay, 30), events).longBreak).toMatchObject({
      kind: 'rewound',
      gapDays: 30,
      isWarningDue: true,
    });
  });

  it('keeps the question open after a Partly rowed row, so the 14-day default and a later answer still apply', () => {
    const partlyDay = addDays(lastRowDay, 8);
    const events = [...weekOneDone, plan(partlyDay, 4, 'partlyRowed')];
    expect(planOn(addDays(lastRowDay, 9), events)).toMatchObject({
      waitingSessionIndex: 4,
      longBreak: { kind: 'ask', gapDays: 9, defaultChoice: 'pickUp' },
    });
    const fifteen = addDays(lastRowDay, 15);
    expect(planOn(fifteen, events)).toMatchObject({
      waitingSessionIndex: firstOfWeek(1),
      longBreak: { kind: 'ask', gapDays: 15, defaultChoice: 'easeBackIn' },
    });
    expect(planOn(fifteen, [...events, resume(fifteen, 'pickUp')])).toMatchObject({
      waitingSessionIndex: 4,
      longBreak: null,
    });
  });

  it('rewinds two weeks from the session waiting before the break, after an answer of "Ease back in"', () => {
    // Weeks 1–4 done: session 12, week 5's first, waits. Easing back in puts week 4 first.
    const toWeekFive = completedRun(SAT, 0, 11);
    const twenty = addDays(SAT, 11 + 20);
    const eased = [...toWeekFive, resume(twenty, 'easeBackIn')];
    expect(planOn(twenty, eased).waitingSessionIndex).toBe(firstOfWeek(4));
    const thirty = addDays(SAT, 11 + 30);
    const rewound = stateOn(thirty, eased);
    if (rewound.path !== 'fourByFour' || rewound.stage !== 'underway') throw new Error('No plan');
    expect(rewound.plan.waitingSessionIndex).toBe(firstOfWeek(3));
    expect(rewound.routeLength).toBe(12 + 6 + 11);
    const partly = [...toWeekFive, plan(twenty, firstOfWeek(4), 'partlyRowed')];
    expect(planOn(thirty, partly).waitingSessionIndex).toBe(firstOfWeek(3));
  });

  it('keeps the safety warning due after a rewind until it’s accepted, even after a Partly rowed row', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    const back = addDays(SAT, 11 + 30);
    const partly = [...toWeekFive, plan(back, firstOfWeek(3), 'partlyRowed')];
    expect(planOn(addDays(back, 1), partly).longBreak).toEqual({
      kind: 'rewound',
      gapDays: 31,
      isWarningDue: true,
    });
    // Accepted on day 29, the warning isn't asked again a week later.
    const accepted = { ...SETTINGS, warningAcknowledgedDay: addDays(SAT, 11 + 29) };
    expect(planOn(addDays(back, 6), toWeekFive, { settings: accepted }).longBreak).toEqual({
      kind: 'rewound',
      gapDays: 36,
      isWarningDue: false,
    });
    // Accepted on day 27, before this break reached 28 days, it's due again.
    const early = { ...SETTINGS, warningAcknowledgedDay: addDays(SAT, 11 + 27) };
    expect(planOn(back, toWeekFive, { settings: early }).longBreak).toMatchObject({
      isWarningDue: true,
    });
  });

  it('rows a session started just after midnight as home showed it the evening before, at either change of break', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    const last = addDays(SAT, 11);
    // Day 27 shows week 4 first under the default "Ease back in"; at 00:01 on day 28 it's a rewind.
    expect(planOn(addDays(last, 27), toWeekFive).waitingSessionIndex).toBe(9);
    expect(planOn(addDays(last, 29), [...toWeekFive, plan(addDays(last, 28), 9)])).toMatchObject({
      waitingSessionIndex: 10,
      longBreak: null,
    });
    // Answered "Pick up" on day 20, day 27 shows session 12, rowed at 00:01 on day 28.
    const answered = [...toWeekFive, resume(addDays(last, 20), 'pickUp')];
    expect(
      planOn(addDays(last, 29), [...answered, plan(addDays(last, 28), 12)]).waitingSessionIndex,
    ).toBe(13);
  });

  it('rows a spacing swap shown the evening before, after the break changes overnight', () => {
    // Session 4 (hard) is Partly rowed on day 12, so day 13 offers easy session 5 in its place.
    const partly = [...weekOneDone, plan(addDays(lastRowDay, 12), 4, 'partlyRowed')];
    expect(planOn(addDays(lastRowDay, 13), partly).today).toMatchObject({
      sessionIndex: 5,
      isSwappedForSpacing: true,
    });
    const rowed = [...partly, plan(addDays(lastRowDay, 14), 5)];
    expect(planOn(addDays(lastRowDay, 15), rowed).waitingSessionIndex).toBe(4);
  });

  it('refuses a row of the old waiting session long into a break, which would skip the rewind and the warning', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    const sixty = addDays(SAT, 11 + 60);
    expect(planOn(sixty, toWeekFive).waitingSessionIndex).toBe(6);
    expect(() => stateOn(sixty, [...toWeekFive, plan(sixty, 12)])).toThrow(
      `Session 12 was rowed on ${sixty} but wasn't offered`,
    );
  });

  it('counts a rewind from the rower’s place in the plan, even after rowing a repeated session', () => {
    // Weeks 1–4 done, back after 8 days easing back in, one week-4 repeat (9) rowed, then 30 days away.
    const toWeekFive = completedRun(SAT, 0, 11);
    const back = addDays(SAT, 11 + 8);
    const events = [...toWeekFive, resume(back, 'easeBackIn'), plan(back, 9)];
    const rewound = stateOn(addDays(back, 30), events);
    if (rewound.path !== 'fourByFour' || rewound.stage !== 'underway') throw new Error('No plan');
    expect(rewound.plan.waitingSessionIndex).toBe(firstOfWeek(3));
    expect(rewound.routeLength).toBe(13 + 17);
  });

  it('rewinds again after a second long break, with the warning due again', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    const firstBack = addDays(SAT, 11 + 30);
    const events = [...toWeekFive, plan(firstBack, 6)];
    const settings = { ...SETTINGS, warningAcknowledgedDay: firstBack };
    expect(planOn(addDays(firstBack, 30), events, { settings })).toMatchObject({
      waitingSessionIndex: 6,
      longBreak: { kind: 'rewound', gapDays: 30, isWarningDue: true },
    });
  });

  it('rewinds an unanswered question once the gap reaches 28 days', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    expect(planOn(addDays(SAT, 11 + 15), toWeekFive).waitingSessionIndex).toBe(9);
    expect(planOn(addDays(SAT, 11 + 30), toWeekFive)).toMatchObject({
      waitingSessionIndex: 6,
      longBreak: { kind: 'rewound', gapDays: 30 },
    });
  });

  it('counts missed rowing days again from the first row or answer during a break', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    // Back on Friday 13 February after 30 days, Partly rowing; Saturday the 14th is then missed.
    const back = addDays(SAT, 11 + 30);
    expect(back).toBe('2026-02-13');
    const events = [...toWeekFive, plan(back, 6, 'partlyRowed')];
    expect(planOn('2026-02-18', events).waitingSinceDay).toBe('2026-02-14');
    expect(planOn('2026-02-18', toWeekFive).waitingSinceDay).toBeNull();
  });

  it('rows a session started just after midnight as home showed it before the break', () => {
    // Day 13 shows "Pick up" with session 4; the row starts at 00:01 on day 14, when "Ease back in" is the default.
    const fourteen = addDays(lastRowDay, 14);
    expect(planOn(addDays(lastRowDay, 13), weekOneDone).waitingSessionIndex).toBe(4);
    expect(stateOn(addDays(fourteen, 1), [...weekOneDone, plan(fourteen, 4)])).toMatchObject({
      stops: 5,
      routeLength: 23,
      plan: { waitingSessionIndex: 5, longBreak: null },
    });
  });

  it('eases back in once, even when the first row back is only Partly rowed', () => {
    // Waiting at week 3's hard session, so a second ease-back-in would add week 1 too.
    const toWeekThree = completedRun(SAT, 0, 6);
    const back = addDays(SAT, 6 + 8);
    const events = [...toWeekThree, resume(back, 'easeBackIn'), plan(back, 3, 'partlyRowed')];
    expect(stateOn(addDays(back, 1), events)).toMatchObject({
      stops: 7,
      routeLength: 7 + 3 + 16,
      plan: { waitingSessionIndex: 3, longBreak: null },
    });
  });

  it('AE18: 30 days away in week 5 resumes at week 3, with the safety warning due until it’s accepted again', () => {
    const toWeekFive = completedRun(SAT, 0, 11);
    expect(BEGINNER_VOYAGE[12]?.week).toBe(5);
    const back = addDays(SAT, 11 + 30);
    expect(planOn(back, toWeekFive)).toMatchObject({
      waitingSessionIndex: firstOfWeek(3),
      waitingSinceDay: null,
      longBreak: { kind: 'rewound', gapDays: 30, isWarningDue: true },
    });
    const accepted = planOn(back, toWeekFive, {
      settings: { ...SETTINGS, warningAcknowledgedDay: back },
    });
    expect(accepted.longBreak).toEqual({ kind: 'rewound', gapDays: 30, isWarningDue: false });
  });

  it('doesn’t ask after 6 days, and Row freely in the gap doesn’t reset it', () => {
    expect(planOn(addDays(lastRowDay, 6), weekOneDone).longBreak).toBeNull();
    const withFree = [...weekOneDone, free(addDays(lastRowDay, 5))];
    expect(planOn(addDays(lastRowDay, 8), withFree).longBreak).toMatchObject({
      kind: 'ask',
      gapDays: 8,
    });
  });
});

describe('the ship and landfall (R22, R54, R56, R59, R62)', () => {
  it('AE11: a Partly rowed session stays next and doesn’t move the ship', () => {
    expect(stateOn('2026-01-05', [plan('2026-01-05', 0, 'partlyRowed')])).toMatchObject({
      stops: 0,
      plan: { waitingSessionIndex: 0 },
    });
  });

  it('lets Row freely happen on the casual path without moving the ship', () => {
    const rows = [casual(SAT), free('2026-01-04')];
    expect(stateOn('2026-01-04', rows, { startPath: 'casual' })).toMatchObject({ stops: 1 });
  });

  it('AE12: a 20′ Easy and a 60′ Hard casual row each move the ship one stop', () => {
    const rows = [casual(SAT, 'easy', 20), casual('2026-01-04', 'hard', 60)];
    expect(stateOn('2026-01-04', rows, { startPath: 'casual' })).toEqual({
      path: 'casual',
      stage: 'underway',
      stops: 2,
      routeLength: 23,
    });
  });

  it('reaches Reykjavík on the 23rd completed casual row, not one Partly rowed, and takes no rows after', () => {
    const rows = Array.from({ length: 22 }, (_, offset) => casual(addDays(SAT, offset)));
    const day = addDays(SAT, 22);
    const options = { startPath: 'casual' } as const;
    expect(stateOn(day, [...rows, casual(day, 'hard', 30, 'partlyRowed')], options).stage).toBe(
      'underway',
    );
    const landed = [...rows, casual(day)];
    expect(stateOn(day, landed, options)).toMatchObject({ stops: 23, stage: 'landfall' });
    expect(() => stateOn(addDays(day, 1), [...landed, casual(addDays(day, 1))], options)).toThrow(
      'A casual row on 2026-01-26 came after the voyage made landfall',
    );
    const afterLanding = [
      ...landed,
      free(addDays(day, 1)),
      casual(addDays(day, 1), 'easy', 20, 'partlyRowed'),
      switchTo(addDays(day, 1), 'fourByFour', 30),
    ];
    expect(stateOn(addDays(day, 1), afterLanding, options)).toMatchObject({
      stops: 23,
      stage: 'landfall',
    });
  });

  it('AE14: switching casual to 4x4 three stops along keeps the ship there and starts week 1', () => {
    const rows = [casual(SAT), casual('2026-01-04'), casual('2026-01-05', 'easy', 20, 'completed')];
    const switched = [...rows, switchTo('2026-01-05', 'fourByFour', 60)];
    expect(stateOn('2026-01-06', switched, { startPath: 'casual' })).toMatchObject({
      path: 'fourByFour',
      stops: 3,
      routeLength: 26,
      plan: { waitingSessionIndex: 0 },
    });
  });

  it('keeps the route of the plan as it stood when switching 4x4 to Just row, stretched only by repeats settled', () => {
    const weekOne = completedRun(SAT, 0, 3);
    const back = addDays(SAT, 3 + 20);
    // Twenty days away with "Ease back in" only shown: the switch adds nothing for it.
    expect(stateOn(back, [...weekOne, switchTo(back, 'casual')])).toMatchObject({
      routeLength: 23,
    });
    // A repeat rowed first settles it: the route keeps the three repeated stops.
    const settled = [...weekOne, plan(back, 0), switchTo(back, 'casual', 30)];
    expect(stateOn(back, settled)).toEqual({
      path: 'casual',
      stage: 'underway',
      stops: 5,
      routeLength: 26,
    });
  });

  it('makes landfall once the last plan session is completed', () => {
    expect(stateOn(addDays(SAT, 23), completedRun(SAT, 0, 22))).toEqual({
      path: 'fourByFour',
      stage: 'landfall',
      stops: 23,
      routeLength: 23,
    });
  });
});

// Worked out by hand from R9 and R60 for the rowing days, misses and time away in the test below.
const EXPECTED_BREAKS = [
  // Back after 10 days and answering "Pick up": session 8 still waits.
  {
    day: '2026-02-02',
    prompt: { kind: 'ask', gapDays: 10, defaultChoice: 'pickUp' },
    waitingAfter: 8,
  },
  // Back after 17 days with session 11 (week 4) waiting, easing back in: week 3 first.
  {
    day: '2026-02-23',
    prompt: { kind: 'ask', gapDays: 17, defaultChoice: 'easeBackIn' },
    waitingAfter: 6,
  },
  // Back after 32 days with session 12 (week 5) waiting: two weeks back, to week 3.
  {
    day: '2026-04-03',
    prompt: { kind: 'rewound', gapDays: 32, isWarningDue: true },
    waitingAfter: 6,
  },
];
const EXPECTED_ROWED = [
  ...[0, 1, 2, 3, 4, 5, 6, 7],
  ...[8, 9, 10],
  ...[6, 7, 8, 11],
  // Session 7 is stopped early on Monday 6 April, so Tuesday rows easy session 8 in its place.
  ...[6, 8, 7, 9, 10, 11],
  ...[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
];

describe('a full Beginner voyage, rowed as home offers it', () => {
  it('spaces hard sessions, handles three long breaks as R9 and R60 say, and makes landfall at the plan’s end', () => {
    // Mon, Tue and Fri: Monday and Tuesday are next to each other, so spacing has work to do.
    const rowingDays: readonly Weekday[] = [1, 2, 5];
    let settings: ScheduleSettings = { rowingDays, warningAcknowledgedDay: SAT };
    const missed = new Set(['2026-01-13']);
    // Away three times: 10 days ("Pick up"), then 17 ("Ease back in"), then 32 (a rewind).
    const isAway = (day: LocalDay) =>
      (day > '2026-01-23' && day < '2026-02-02') ||
      (day > '2026-02-06' && day < '2026-02-23') ||
      (day > '2026-03-02' && day < '2026-04-02');
    const answers: ResumeChoice[] = ['pickUp', 'easeBackIn'];
    let hasStoppedAHardSession = false;
    const events: HistoryEvent[] = [];
    const breaks: { day: LocalDay; prompt: LongBreakPrompt; waitingAfter: number }[] = [];
    const rowed: number[] = [];
    let swaps = 0;
    let day = SAT;
    const history = () => ({ startDay: SAT, startPath: 'fourByFour' as const, events });
    for (; day < '2026-12-31'; day = addDays(day, 1)) {
      if (!rowingDays.includes(weekdayOf(day)) || missed.has(day) || isAway(day)) continue;
      const state = voyageState(BEGINNER_VOYAGE, history(), settings, day);
      if (state.stage === 'landfall') break;
      if (state.path !== 'fourByFour') throw new Error('Left the 4x4 path');
      const { longBreak } = state.plan;
      if (longBreak?.kind === 'ask') {
        const answer = answers.shift();
        if (answer === undefined) throw new Error(`An unplanned question on ${day}`);
        events.push(resume(day, answer));
      }
      if (longBreak?.kind === 'rewound' && longBreak.isWarningDue) {
        settings = { ...settings, warningAcknowledgedDay: day };
      }
      const offered = voyageState(BEGINNER_VOYAGE, history(), settings, day);
      if (offered.path !== 'fourByFour' || offered.stage !== 'underway') throw new Error('No plan');
      if (longBreak !== null) {
        breaks.push({ day, prompt: longBreak, waitingAfter: offered.plan.waitingSessionIndex });
      }
      const { today } = offered.plan;
      if (today.kind !== 'session') continue;
      if (today.isSwappedForSpacing) swaps += 1;
      // The first hard session on a Monday is stopped early, so Tuesday's must give way to an easy row.
      const isStoppedEarly =
        !hasStoppedAHardSession &&
        weekdayOf(day) === 1 &&
        BEGINNER_VOYAGE[today.sessionIndex]?.kind === 'hard';
      if (isStoppedEarly) hasStoppedAHardSession = true;
      events.push(plan(day, today.sessionIndex, isStoppedEarly ? 'partlyRowed' : 'completed'));
      if (!isStoppedEarly) rowed.push(today.sessionIndex);
    }

    const hardDays = events.flatMap((event) =>
      event.kind === 'row' &&
      event.row.kind === 'voyage' &&
      BEGINNER_VOYAGE[event.row.sessionIndex]?.kind === 'hard'
        ? [event.day]
        : [],
    );
    expect(swaps).toBeGreaterThan(0);
    expect(
      hardDays.some((hard, index) => index > 0 && addDays(hardDays[index - 1] ?? '', 1) === hard),
    ).toBe(false);
    expect(answers).toEqual([]);
    expect(breaks).toEqual(EXPECTED_BREAKS);
    expect(rowed).toEqual(EXPECTED_ROWED);
    expect(voyageState(BEGINNER_VOYAGE, history(), settings, day)).toEqual({
      path: 'fourByFour',
      stage: 'landfall',
      stops: EXPECTED_ROWED.length,
      routeLength: EXPECTED_ROWED.length,
    });
  });
});
