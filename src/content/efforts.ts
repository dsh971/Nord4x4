import type { CasualEffortSpecs } from '../domain/casual/planCasualRow';
import { EASY_RATE } from '../domain/session/sessionBuilders';
import { EASY_ROWS } from './easyRows';

/**
 * The three casual efforts (R57, R58). Zones from the coach packet, section 3; the drum rates are
 * drafts, kept under the 24–28 spm ceiling the packet floats for beginner pushes (question 5, R17).
 */
export const CASUAL_EFFORT_SPECS: CasualEffortSpecs = {
  // Easy is the voyage's steady band (R57), so an edit to the easy rows' zone moves it too; its drum
  // is the shared easy drum every easy-scene segment rows at.
  easy: { zone: EASY_ROWS.zone, rate: EASY_RATE, scene: 'easy' },
  intermediate: {
    zone: { lowPercentOfMax: 70, highPercentOfMax: 80 },
    rate: { strokesPerMinute: 22, strokeRateRange: { low: 20, high: 24 } },
    scene: 'swell',
  },
  hard: {
    zone: { lowPercentOfMax: 80, highPercentOfMax: 85 },
    rate: { strokesPerMinute: 24, strokeRateRange: { low: 22, high: 26 } },
    scene: 'rough',
  },
};
