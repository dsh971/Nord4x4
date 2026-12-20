import { planHardSession } from '../domain/program/planSession';
import type { SessionPlan } from '../domain/session/sessionPlan';
import { BEGINNER_PROGRAM, BEGINNER_VOYAGE } from './voyages/beginner';

/** Where the slice's session sits in the Beginner voyage: week 3's hard session. */
export const SLICE_SESSION_INDEX = BEGINNER_VOYAGE.findIndex(
  (entry) => entry.kind === 'hard' && entry.week === 3,
);
const sliceEntry = BEGINNER_VOYAGE[SLICE_SESSION_INDEX];
if (sliceEntry?.kind !== 'hard') throw new Error('The Beginner voyage has no week 3 hard session');

/**
 * The one session the rowable slice rows (U7): the Beginner voyage's week 3 hard session, 3×3′ with
 * 3′ rests at 85–90% of max HR, 30 minutes, coached by effort since the slice has no strap.
 */
export const SLICE_PLAN: SessionPlan = planHardSession(sliceEntry, BEGINNER_PROGRAM, {
  coachingMode: 'effort',
  isShortOnTime: false,
});
