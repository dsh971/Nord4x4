import type { RowingPath } from '../profile/profile';
import type { VoyageEntry } from '../program/voyage';
import type { RowIdentity } from '../rows/rowRecord';
import type { RowOutcome } from '../session/outcome';
import type { LocalDay } from '../rows/localDay';
import { addDays, daysBetween, laterDay } from './calendar';
import { longBreakOf, type LongBreak, type ResumeChoice } from './longBreak';

/** One thing the rower did, when it happened: a saved row, an answer to the long-break question, a path switch. */
export type HistoryEvent =
  | {
      readonly kind: 'row';
      /** Wall-clock ms the row started; events replay in this order. */
      readonly atMs: number;
      /** The local day the row started on (R62). */
      readonly day: LocalDay;
      readonly row: RowIdentity;
      readonly outcome: RowOutcome;
    }
  | {
      readonly kind: 'resume';
      readonly atMs: number;
      readonly day: LocalDay;
      readonly choice: ResumeChoice;
    }
  | {
      readonly kind: 'switchPath';
      readonly atMs: number;
      readonly day: LocalDay;
      readonly to: RowingPath;
    };

/**
 * One voyage's history. Each landfall choice, repeating the voyage or Just row, starts a new voyage
 * with its own history (R22); `switchPath` is the Settings switch (R59).
 */
export type VoyageHistory = {
  readonly startDay: LocalDay;
  readonly startPath: RowingPath;
  readonly events: readonly HistoryEvent[];
};

/** What the 4x4 plan offers on a day (R9, R21, R49). */
export type TodaysSession =
  | {
      readonly kind: 'session';
      readonly sessionIndex: number;
      readonly isSwappedForSpacing: boolean;
    }
  /** Yesterday was a hard session, the waiting one is hard, and only hard ones are left: rest or Row freely. */
  | { readonly kind: 'rest' }
  /** A plan session was already completed that day: at most one a day. */
  | { readonly kind: 'rowedToday' };

/** The long break home shows on a day: an open question, or a rewind since `sinceDay`'s row (R60). */
export type PendingBreak =
  | { readonly kind: 'ask'; readonly gapDays: number; readonly defaultChoice: ResumeChoice }
  | { readonly kind: 'rewind'; readonly gapDays: number; readonly sinceDay: LocalDay };

/** The 4x4 plan as replayed up to a day. */
export type ReplayedPlan = {
  /** The plan sessions still to row on that day, in session order, the waiting one first. */
  readonly queue: readonly number[];
  readonly today: TodaysSession;
  /** The first day a rowing day without the waiting session can count as missed from (R21, R62). */
  readonly waitingFrom: LocalDay;
  /** Shown until answered, or until a completed row; `queue` already follows its default (R60). */
  readonly pendingBreak: PendingBreak | null;
};

/** A voyage replayed up to `day`: today, or the last event's day if that's later. */
export type ReplayedVoyage =
  | {
      readonly path: 'casual';
      readonly day: LocalDay;
      readonly stops: number;
      readonly routeLength: number;
    }
  | {
      readonly path: 'fourByFour';
      readonly day: LocalDay;
      readonly stops: number;
      readonly plan: ReplayedPlan;
    };

// The plan between completed rows. A break since the last one is never written into `base`: a day's
// queue is worked out from `base`, the break on that day and the rower's answer, so a longer break
// replaces a shorter one instead of stacking on it, and a Partly rowed row changes nothing.
type PlanState = {
  // The sessions to row as they stood after the last completed row, in session order.
  base: number[];
  // Every session completed at least once. The lowest one never completed is the rower's place in
  // the plan, which a break counts back from, whatever repeats were rowed since (R60).
  everCompleted: Set<number>;
  hardRowDays: Set<LocalDay>;
  completedDays: Set<LocalDay>;
  waitingFrom: LocalDay;
  // The long-break gap counts from here (R60); null until the plan's first completed row, since
  // R60 is about coming back, not about starting.
  lastCompletedDay: LocalDay | null;
  answer: ResumeChoice | null;
  // The first day the rower answered or rowed during the break: missed rowing days count from it.
  breakSeenDay: LocalDay | null;
};

type ReplayState = {
  path: RowingPath;
  stops: number;
  casualRouteLength: number;
  plan: PlanState;
};

/**
 * Replays a voyage's history in time order up to `today`, which is taken as the last event's day if
 * that's later (a clock or time-zone change); throws on a history that can't happen.
 */
export function replayVoyage(
  voyage: readonly VoyageEntry[],
  history: VoyageHistory,
  today: LocalDay,
): ReplayedVoyage {
  const state: ReplayState = {
    path: history.startPath,
    stops: 0,
    casualRouteLength: voyage.length,
    plan: freshPlan(voyage, history.startDay),
  };
  const events = [...history.events].sort((first, second) => first.atMs - second.atMs);
  let day = today;
  for (const event of events) {
    applyEvent(state, voyage, event);
    day = laterDay(day, event.day);
  }
  if (state.path === 'casual') {
    return { path: 'casual', day, stops: state.stops, routeLength: state.casualRouteLength };
  }
  const { plan } = state;
  const longBreak = breakOn(plan, day);
  return {
    path: 'fourByFour',
    day,
    stops: state.stops,
    plan: {
      queue: queueOn(voyage, plan, day),
      today: offerOn(voyage, plan, day),
      waitingFrom: waitingFromOn(plan, longBreak, day),
      pendingBreak: pendingBreakOf(plan, longBreak),
    },
  };
}

function freshPlan(voyage: readonly VoyageEntry[], startDay: LocalDay): PlanState {
  return {
    base: voyage.map((_, index) => index),
    everCompleted: new Set(),
    hardRowDays: new Set(),
    completedDays: new Set(),
    waitingFrom: startDay,
    lastCompletedDay: null,
    answer: null,
    breakSeenDay: null,
  };
}

function isLandfall(state: ReplayState): boolean {
  return state.path === 'casual'
    ? state.stops >= state.casualRouteLength
    : state.plan.base.length === 0;
}

function applyEvent(state: ReplayState, voyage: readonly VoyageEntry[], event: HistoryEvent): void {
  // Row freely, on either path and even after landfall, moves nothing and counts for neither
  // spacing nor the gap (R20).
  if (event.kind === 'row' && event.row.kind === 'free') return;
  // Landfall ends the voyage: a row that moves the ship can't follow it, and the rower's next
  // choice starts a new voyage with its own path (R22, R62), so anything else changes nothing.
  if (isLandfall(state)) {
    if (event.kind === 'row' && event.outcome === 'completed') {
      throw new Error(
        `A ${event.row.kind} row on ${event.day} came after the voyage made landfall`,
      );
    }
    return;
  }
  switch (event.kind) {
    case 'resume': {
      // An answer applies to the question it answers; with none open, there's nothing to answer.
      if (state.path !== 'fourByFour') return;
      const { plan } = state;
      if (plan.answer === null && breakOn(plan, event.day).kind === 'ask') {
        plan.answer = event.choice;
        plan.breakSeenDay ??= event.day;
      }
      return;
    }
    case 'switchPath':
      if (event.to === state.path) return;
      if (event.to === 'fourByFour') {
        // The plan starts at week 1 with the ship where it is; the route stretches to fit (R59).
        state.plan = freshPlan(voyage, event.day);
      } else {
        // Only the plan as it stood after the last completed row: an unsettled break adds nothing.
        state.casualRouteLength = state.stops + state.plan.base.length;
      }
      state.path = event.to;
      return;
    case 'row':
      applyRow(state, voyage, event);
  }
}

function applyRow(
  state: ReplayState,
  voyage: readonly VoyageEntry[],
  event: Extract<HistoryEvent, { kind: 'row' }>,
): void {
  const { row, day, outcome } = event;
  const expectedPath: RowingPath = row.kind === 'casual' ? 'casual' : 'fourByFour';
  if (state.path !== expectedPath) {
    throw new Error(`A ${row.kind} row on ${day} was saved on the ${state.path} path`);
  }
  if (row.kind === 'casual') {
    if (outcome === 'completed') state.stops += 1;
    return;
  }
  if (row.kind !== 'voyage') return;
  const { plan } = state;
  // A row counts if home offered it on its start day or the day before: a screen left open
  // overnight, or a row started just after midnight, rows what the rower saw.
  const offerDay = [day, addDays(day, -1)].find((candidate) => {
    const offer = offerOn(voyage, plan, candidate);
    return offer.kind === 'session' && offer.sessionIndex === row.sessionIndex;
  });
  if (offerDay === undefined) {
    throw new Error(`Session ${row.sessionIndex} was rowed on ${day} but wasn't offered`);
  }
  if (entryAt(voyage, row.sessionIndex).kind === 'hard') plan.hardRowDays.add(day);
  // A Partly rowed session stays waiting, and an open long-break question stays open (R60).
  if (outcome !== 'completed') {
    if (breakOn(plan, day).kind !== 'none') plan.breakSeenDay ??= day;
    return;
  }
  if (plan.completedDays.has(day)) {
    throw new Error(`A second plan session was completed on ${day}`);
  }
  plan.base = queueOn(voyage, plan, offerDay).filter((index) => index !== row.sessionIndex);
  plan.everCompleted.add(row.sessionIndex);
  plan.completedDays.add(day);
  plan.lastCompletedDay = laterDay(plan.lastCompletedDay ?? day, day);
  plan.waitingFrom = laterDay(plan.waitingFrom, addDays(day, 1));
  plan.answer = null;
  plan.breakSeenDay = null;
  state.stops += 1;
}

// What home offers on `day`: the waiting session or, after yesterday's hard session, the first that
// isn't hard in place of a hard one (R9); and one completed plan session a day (R21).
function offerOn(voyage: readonly VoyageEntry[], plan: PlanState, day: LocalDay): TodaysSession {
  if (plan.completedDays.has(day)) return { kind: 'rowedToday' };
  const queue = queueOn(voyage, plan, day);
  const [waiting] = queue;
  if (waiting === undefined) return { kind: 'rest' };
  const isHardYesterday = plan.hardRowDays.has(addDays(day, -1));
  if (!isHardYesterday || entryAt(voyage, waiting).kind !== 'hard') {
    return { kind: 'session', sessionIndex: waiting, isSwappedForSpacing: false };
  }
  const gentler = queue.find((index) => entryAt(voyage, index).kind !== 'hard');
  return gentler === undefined
    ? { kind: 'rest' }
    : { kind: 'session', sessionIndex: gentler, isSwappedForSpacing: true };
}

function breakOn(plan: PlanState, day: LocalDay): LongBreak {
  if (plan.lastCompletedDay === null) return { kind: 'none' };
  return longBreakOf(daysBetween(plan.lastCompletedDay, day));
}

// The sessions to row on `day`. "Ease back in" puts the plan week before the rower's place first;
// 28 days or more rewind to the start of the plan week two before it (R60).
function queueOn(voyage: readonly VoyageEntry[], plan: PlanState, day: LocalDay): number[] {
  const longBreak = breakOn(plan, day);
  const place = voyage.findIndex((_, index) => !plan.everCompleted.has(index));
  if (place === -1 || longBreak.kind === 'none') return plan.base;
  const repeated =
    longBreak.kind === 'rewind'
      ? sessionsFromWeekStart(voyage, place, 2)
      : (plan.answer ?? longBreak.defaultChoice) === 'easeBackIn'
        ? previousWeekSessions(voyage, place)
        : [];
  return [...new Set([...repeated, ...plan.base])].sort((first, second) => first - second);
}

function pendingBreakOf(plan: PlanState, longBreak: LongBreak): PendingBreak | null {
  if (longBreak.kind === 'none' || plan.lastCompletedDay === null) return null;
  if (longBreak.kind === 'rewind') {
    return { kind: 'rewind', gapDays: longBreak.gapDays, sinceDay: plan.lastCompletedDay };
  }
  return plan.answer === null ? longBreak : null;
}

// A break restarts "Waiting from": rowing days missed while away don't count, only those from the
// first day the rower answered or rowed during it (R60, R62).
function waitingFromOn(plan: PlanState, longBreak: LongBreak, day: LocalDay): LocalDay {
  if (longBreak.kind === 'none') return plan.waitingFrom;
  return laterDay(plan.waitingFrom, plan.breakSeenDay ?? day);
}

// The plan week before the rower's place; in week 1 there's none, so week 1 starts over.
function previousWeekSessions(voyage: readonly VoyageEntry[], place: number): number[] {
  const week = entryAt(voyage, place).week;
  if (week === 1) return sessionsFromWeekStart(voyage, place, 0);
  return indicesWhere(voyage, (entry) => entry.week === week - 1);
}

// Every session from the start of the plan week `weeksBack` before the rower's place, up to it.
function sessionsFromWeekStart(
  voyage: readonly VoyageEntry[],
  place: number,
  weeksBack: number,
): number[] {
  const fromWeek = Math.max(1, entryAt(voyage, place).week - weeksBack);
  return indicesWhere(voyage, (entry, index) => entry.week >= fromWeek && index < place);
}

function indicesWhere(
  voyage: readonly VoyageEntry[],
  isIncluded: (entry: VoyageEntry, index: number) => boolean,
): number[] {
  return voyage.flatMap((entry, index) => (isIncluded(entry, index) ? [index] : []));
}

function entryAt(voyage: readonly VoyageEntry[], index: number): VoyageEntry {
  const entry = voyage[index];
  if (entry === undefined) throw new Error(`The voyage has no session ${index}`);
  return entry;
}
