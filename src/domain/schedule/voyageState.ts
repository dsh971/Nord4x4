import type { Weekday } from '../profile/profile';
import type { VoyageEntry } from '../program/voyage';
import type { LocalDay } from '../rows/localDay';
import { addDays, daysBetween, weekdayOf } from './calendar';
import { REWIND_FROM_DAYS, type ResumeChoice } from './longBreak';
import {
  replayVoyage,
  type PendingBreak,
  type TodaysSession,
  type VoyageHistory,
} from './planQueue';

/** The long-break question or rewind home shows on the 4x4 path (R60). */
export type LongBreakPrompt =
  | { readonly kind: 'ask'; readonly gapDays: number; readonly defaultChoice: ResumeChoice }
  | { readonly kind: 'rewound'; readonly gapDays: number; readonly isWarningDue: boolean };

/** The 4x4 plan's part of home: what's waiting, what to row today, and any long break. */
export type PlanToday = {
  readonly waitingSessionIndex: number;
  /** The first rowing day the waiting session went unrowed, for "Waiting from Wed" (R21). */
  readonly waitingSinceDay: LocalDay | null;
  readonly today: TodaysSession;
  readonly isRowingDay: boolean;
  /** Shown until answered; the plan above already follows its default (R60). */
  readonly longBreak: LongBreakPrompt | null;
};

/**
 * Where the voyage stands on a day. Landfall on the casual path offers a new voyage (R62); on the
 * 4x4 path it offers a repeat or Just row (R22), either of which starts a new voyage.
 */
export type VoyageState =
  | {
      readonly path: 'casual';
      readonly stage: 'underway' | 'landfall';
      /** Completed rows so far: the ship's place on the route (R54, R56, R62). */
      readonly stops: number;
      readonly routeLength: number;
    }
  | {
      readonly path: 'fourByFour';
      readonly stage: 'landfall';
      readonly stops: number;
      readonly routeLength: number;
    }
  | {
      readonly path: 'fourByFour';
      readonly stage: 'underway';
      readonly stops: number;
      /** Stops at landfall; repeated sessions and a switch to 4x4 stretch it (R59, R60). */
      readonly routeLength: number;
      readonly plan: PlanToday;
    };

/** The rower's answers that shape the plan: rowing days, and when the safety warning was last accepted. */
export type ScheduleSettings = {
  readonly rowingDays: readonly Weekday[];
  readonly warningAcknowledgedDay: LocalDay | null;
};

/** Where the voyage stands on `today`, from its history (U11). */
export function voyageState(
  voyage: readonly VoyageEntry[],
  history: VoyageHistory,
  settings: ScheduleSettings,
  today: LocalDay,
): VoyageState {
  const replayed = replayVoyage(voyage, history, today);
  if (replayed.path === 'casual') {
    const stage = replayed.stops >= replayed.routeLength ? 'landfall' : 'underway';
    return { path: 'casual', stage, stops: replayed.stops, routeLength: replayed.routeLength };
  }
  const { plan, stops, day } = replayed;
  const routeLength = stops + plan.queue.length;
  const [waiting] = plan.queue;
  if (waiting === undefined) return { path: 'fourByFour', stage: 'landfall', stops, routeLength };
  return {
    path: 'fourByFour',
    stage: 'underway',
    stops,
    routeLength,
    plan: {
      waitingSessionIndex: waiting,
      waitingSinceDay: firstMissedRowingDay(settings.rowingDays, plan.waitingFrom, day),
      today: plan.today,
      isRowingDay: settings.rowingDays.includes(weekdayOf(day)),
      longBreak: longBreakPrompt(plan.pendingBreak, settings),
    },
  };
}

function longBreakPrompt(
  pendingBreak: PendingBreak | null,
  settings: ScheduleSettings,
): LongBreakPrompt | null {
  if (pendingBreak === null) return null;
  if (pendingBreak.kind === 'ask') return pendingBreak;
  // After 28 days the warning shows again before the next row, until it's accepted again (R5, R60).
  const dueFrom = addDays(pendingBreak.sinceDay, REWIND_FROM_DAYS);
  const { warningAcknowledgedDay } = settings;
  const isWarningDue =
    warningAcknowledgedDay === null || daysBetween(dueFrom, warningAcknowledgedDay) < 0;
  return { kind: 'rewound', gapDays: pendingBreak.gapDays, isWarningDue };
}

// The first rowing day from `from` until yesterday; a rowing day that ended without the waiting
// session rowed is a missed one (R62).
function firstMissedRowingDay(
  rowingDays: readonly Weekday[],
  from: LocalDay,
  today: LocalDay,
): LocalDay | null {
  for (let day = from; daysBetween(day, today) > 0; day = addDays(day, 1)) {
    if (rowingDays.includes(weekdayOf(day))) return day;
  }
  return null;
}
