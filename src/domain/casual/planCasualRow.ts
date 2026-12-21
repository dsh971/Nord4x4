import {
  CASUAL_LENGTHS,
  isCasualEffort,
  isCasualLength,
  type CasualEffort,
  type CasualLength,
} from '../profile/profile';
import { timedSegment, type RowingRate } from '../session/sessionBuilders';
import {
  DEFAULT_GET_SEATED_HOLD_MS,
  type CoachingMode,
  type HeartRateZone,
  type SceneState,
  type SessionPlan,
} from '../session/sessionPlan';
import { MINUTE } from '../time';

/** What one casual effort rows at: its zone, drum rate and water (R57, R58). */
export type CasualEffortSpec = {
  readonly zone: HeartRateZone;
  readonly rate: RowingRate;
  readonly scene: Extract<SceneState, 'easy' | 'swell' | 'rough'>;
};

/** Every casual effort's spec: data, so a coach's change touches no logic (KTD16). */
export type CasualEffortSpecs = Record<CasualEffort, CasualEffortSpec>;

const WARM_UP_MS = 5 * MINUTE;
const COOL_DOWN_MS = 5 * MINUTE;

/** A casual row: a 5′ warm-up and cool-down on calm water around one steady block (R57); throws off the lists. */
export function planCasualRow(
  effort: CasualEffort,
  length: CasualLength,
  coachingMode: CoachingMode,
  specs: CasualEffortSpecs,
): SessionPlan {
  if (!isCasualEffort(effort)) {
    throw new Error(`There is no casual effort "${effort}"`);
  }
  if (!isCasualLength(length)) {
    throw new Error(
      `A casual row can't have length ${length}; it's one of ${CASUAL_LENGTHS.join(', ')} min`,
    );
  }
  const spec = specs[effort];
  return {
    segments: [
      timedSegment('warmUp', WARM_UP_MS),
      {
        ...timedSegment('steady', length * MINUTE - WARM_UP_MS - COOL_DOWN_MS, spec.zone),
        ...spec.rate,
        scene: spec.scene,
        // A casual effort must also be a coaching level; adding an effort that isn't fails here.
        effortLevel: effort,
      },
      timedSegment('coolDown', COOL_DOWN_MS),
    ],
    getSeatedHoldMs: DEFAULT_GET_SEATED_HOLD_MS,
    coachingMode,
  };
}
