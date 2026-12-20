import type { Program } from '../domain/program/voyage';
import { MINUTE } from '../domain/time';

/** The benchmark row: 12 minutes at a fixed 20 spm, rowed in weeks 1 and 8 (R45; draft, coach item 5a). */
export const BENCHMARK: Program['benchmark'] = { durationMs: 12 * MINUTE, strokesPerMinute: 20 };
