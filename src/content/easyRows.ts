import type { EasyRowContent } from '../domain/program/voyage';
import { MINUTE } from '../domain/time';

/** Easy rows: the steady zone, the rate ladder and the technique row's drills (R13; draft, coach items 2a–2c). */
export const EASY_ROWS: EasyRowContent = {
  zone: { lowPercentOfMax: 60, highPercentOfMax: 70 },
  ladder: [
    { strokesPerMinute: 18, strokeRateRange: { low: 17, high: 19 }, share: 1 },
    { strokesPerMinute: 20, strokeRateRange: { low: 19, high: 21 }, share: 1 },
    { strokesPerMinute: 22, strokeRateRange: { low: 21, high: 23 }, share: 1 },
  ],
  techniqueWarmUpMs: 3 * MINUTE,
  techniqueDrills: [
    { name: 'Pause at the finish', durationMs: 2 * MINUTE },
    { name: 'Legs only', durationMs: 2 * MINUTE },
    { name: 'Legs and body', durationMs: 2 * MINUTE },
  ],
  techniqueFinish: 'Full stroke',
};
