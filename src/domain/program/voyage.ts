import type { HeartRateZone, StrokeRateRange } from '../session/sessionPlan';

/** One week's hard session, as the R10 table sets it. */
export type HardSessionSpec = {
  readonly pushCount: number;
  readonly pushMs: number;
  readonly restMs: number;
  readonly pushZone: HeartRateZone;
  /** Whether the session offers one more push, rowed in the same session (R10, week 7). */
  readonly hasOptionalFifthPush: boolean;
};

/** A slot in a week, in the order the rower meets it. */
export type WeekRow = 'hard' | 'easy' | 'long' | 'benchmark';

/** One week of a voyage: its hard session and the order of its rows. */
export type VoyageWeek = {
  readonly week: number;
  readonly hard: HardSessionSpec;
  readonly rows: readonly WeekRow[];
};

/** The three easy-row formats, in the order they rotate (R13). */
export const EASY_ROW_FORMATS = ['steady', 'rateLadder', 'technique'] as const;
export type EasyRowFormat = (typeof EASY_ROW_FORMATS)[number];

/** One step of the rate ladder; steps share the row's length by their `share` (R13). */
export type LadderStep = {
  readonly strokesPerMinute: number;
  readonly strokeRateRange: StrokeRateRange;
  readonly share: number;
};

/** A technique row's drill: a named block of steady rowing. */
export type TechniqueDrill = { readonly name: string; readonly durationMs: number };

/** What every easy row rows at, and the shape of the ladder and technique formats. */
export type EasyRowContent = {
  readonly zone: HeartRateZone;
  readonly ladder: readonly [LadderStep, ...LadderStep[]];
  /** Steady rowing before the first drill. */
  readonly techniqueWarmUpMs: number;
  /** Rowed in order after the warm-up. */
  readonly techniqueDrills: readonly TechniqueDrill[];
  /** What the rest of a technique row is called, after the drills. */
  readonly techniqueFinish: string;
};

/** Everything a voyage is built from: data, so a coach's change touches no logic (KTD16). */
export type Program = {
  /** Which program and which edit of it: a saved voyage is read against this (KTD16, KTD17). */
  readonly id: string;
  readonly version: number;
  readonly weeks: readonly VoyageWeek[];
  readonly easyRows: EasyRowContent;
  /** The long row: the remembered length times `multiplier`, to the nearest `roundToMinutes` (R14). */
  readonly longRow: { readonly multiplier: number; readonly roundToMinutes: number };
  /** Short on time: one push of this length in place of the hard session's pushes (R12). */
  readonly shortOnTimePushMs: number;
  /** The benchmark row: a fixed length at a fixed drum rate (R45). */
  readonly benchmark: { readonly durationMs: number; readonly strokesPerMinute: number };
};

/** A hard session in the voyage. */
export type HardEntry = {
  readonly kind: 'hard';
  readonly week: number;
  readonly hard: HardSessionSpec;
};

/** A hard session that offers a fifth push (R10): only this can be planned with one. */
export type HardEntryWithFifthPush = HardEntry & {
  readonly hard: HardSessionSpec & { readonly hasOptionalFifthPush: true };
};

/** An easy row in the voyage, with the format it takes in the rotation. */
export type EasyEntry = {
  readonly kind: 'easy';
  readonly week: number;
  readonly format: EasyRowFormat;
  readonly isLong: boolean;
};

/** The benchmark row in the voyage. */
export type BenchmarkEntry = { readonly kind: 'benchmark'; readonly week: number };

/** One planned session of a voyage; its place in the list is its session index (KTD17). */
export type VoyageEntry = HardEntry | EasyEntry | BenchmarkEntry;

/** Whether a hard session offers a fifth push. */
export function hasOptionalFifthPush(entry: HardEntry): entry is HardEntryWithFifthPush {
  return entry.hard.hasOptionalFifthPush;
}
