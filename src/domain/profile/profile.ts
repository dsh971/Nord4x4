/** The two ways to sail the voyage (R1, R55). */
export const ROWING_PATHS = ['fourByFour', 'casual'] as const;
export type RowingPath = (typeof ROWING_PATHS)[number];

/** The rower's self-chosen level; only Beginner is offered in v1 (R3). */
export const LEVELS = ['beginner', 'intermediate', 'expert'] as const;
export type Level = (typeof LEVELS)[number];

/** A casual row's effort (R57); each one coaches its block at the level of the same name. */
export const CASUAL_EFFORTS = ['easy', 'intermediate', 'hard'] as const;
export type CasualEffort = (typeof CASUAL_EFFORTS)[number];

/** Whether a value is one of the casual efforts. */
export function isCasualEffort(value: string): value is CasualEffort {
  return (CASUAL_EFFORTS as readonly string[]).includes(value);
}

/** A casual row's length in minutes (R57). */
export const CASUAL_LENGTHS = [20, 30, 45, 60] as const;
export type CasualLength = (typeof CASUAL_LENGTHS)[number];

/** Whether a value is one of the casual lengths, in minutes. */
export function isCasualLength(value: number): value is CasualLength {
  return (CASUAL_LENGTHS as readonly number[]).includes(value);
}

/** An easy row's length in minutes on the 4x4 path (R7). */
export const EASY_ROW_LENGTHS = [20, 30, 45] as const;
export type EasyRowLength = (typeof EASY_ROW_LENGTHS)[number];

/** The rower's max HR: their own number, or an estimate from age (R4, KTD21). */
export type MaxHeartRate =
  | { readonly source: 'known'; readonly bpm: number }
  | { readonly source: 'age'; readonly age: number; readonly bpm: number };

/** Every source of max HR, for the database's CHECK. */
export const MAX_HEART_RATE_SOURCES = [
  'known',
  'age',
] as const satisfies readonly MaxHeartRate['source'][];

// `satisfies` refuses a source that isn't `MaxHeartRate`'s; this refuses one the list leaves out.
const isEverySourceListed: [
  Exclude<MaxHeartRate['source'], (typeof MAX_HEART_RATE_SOURCES)[number]>,
] extends [never]
  ? true
  : false = true;
void isEverySourceListed;

/** A day of the week, 0 for Sunday, as JavaScript's `Date.getDay()` numbers them. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** The per-layer mixer in Settings (R42), each 0 (off) to 1 (full). */
export type SoundMix = {
  readonly sea: number;
  readonly drum: number;
  readonly crew: number;
  readonly signals: number;
};

/** Everything the app keeps about the rower (U8, R47). */
export type Profile = {
  readonly path: RowingPath;
  readonly name: string;
  readonly level: Level;
  readonly maxHeartRate: MaxHeartRate;
  /** Null until answered: the question has no answer pre-selected (R5). */
  readonly takesHeartRateMedication: boolean | null;
  /** Wall-clock ms of the last "I understand" on the safety warning, or null if never (R5). */
  readonly warningAcknowledgedAtMs: number | null;
  /** The three rowing days on the 4x4 path (R7), empty on the casual path: a set, kept in week order. */
  readonly rowingDays: readonly Weekday[];
  /** The remembered easy-row length (R15). */
  readonly easyRowLength: EasyRowLength;
  /** The last casual choice, the pickers' default (R57); null before the first casual row. */
  readonly lastCasualRow: { readonly effort: CasualEffort; readonly length: CasualLength } | null;
  readonly soundMix: SoundMix;
  readonly isStrokeDemoOn: boolean;
  readonly getSeatedHoldMs: number;
};
