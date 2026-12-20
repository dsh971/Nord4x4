import type { EasyRowLength } from '../profile/profile';
import { hardSession, timedSegment } from '../session/sessionBuilders';
import {
  DEFAULT_GET_SEATED_HOLD_MS,
  type CoachingMode,
  type SessionPlan,
} from '../session/sessionPlan';
import { MINUTE } from '../time';
import { easyRowSegments } from './easyRowFormats';
import type {
  EasyEntry,
  EasyRowFormat,
  HardEntry,
  HardEntryWithFifthPush,
  Program,
} from './voyage';

/** A hard session as planned, or short on time: one push in place of the week's pushes (R12). */
export function planHardSession(
  entry: HardEntry,
  program: Program,
  choices: { readonly coachingMode: CoachingMode; readonly isShortOnTime: boolean },
): SessionPlan {
  const { pushCount, pushMs, restMs, pushZone } = entry.hard;
  const { coachingMode } = choices;
  if (choices.isShortOnTime) {
    return hardSession({
      pushCount: 1,
      pushMs: program.shortOnTimePushMs,
      restMs,
      pushZone,
      coachingMode,
    });
  }
  return hardSession({ pushCount, pushMs, restMs, pushZone, coachingMode });
}

/** A hard session with its optional fifth push, rowed in the same session (R10, week 7). */
export function planHardSessionWithFifthPush(
  entry: HardEntryWithFifthPush,
  coachingMode: CoachingMode,
): SessionPlan {
  const { pushCount, pushMs, restMs, pushZone } = entry.hard;
  return hardSession({ pushCount: pushCount + 1, pushMs, restMs, pushZone, coachingMode });
}

/** A long row's length: the remembered length times the program's multiplier, to its nearest step (R14). */
export function longRowMinutes(easyRowLength: EasyRowLength, program: Program): number {
  const { multiplier, roundToMinutes } = program.longRow;
  return Math.round((easyRowLength * multiplier) / roundToMinutes) * roundToMinutes;
}

/** An easy row at the remembered length, or a long row from it, in its format or one swapped on the card (R13–R16). */
export function planEasyRow(
  entry: EasyEntry,
  program: Program,
  choices: {
    readonly coachingMode: CoachingMode;
    readonly easyRowLength: EasyRowLength;
    readonly format?: EasyRowFormat;
  },
): SessionPlan {
  const minutes = entry.isLong
    ? longRowMinutes(choices.easyRowLength, program)
    : choices.easyRowLength;
  return {
    segments: easyRowSegments(choices.format ?? entry.format, minutes * MINUTE, program.easyRows),
    getSeatedHoldMs: DEFAULT_GET_SEATED_HOLD_MS,
    coachingMode: choices.coachingMode,
  };
}

/** The benchmark row: the program's fixed length at its fixed drum rate (R45). */
export function planBenchmark(program: Program, coachingMode: CoachingMode): SessionPlan {
  const { durationMs, strokesPerMinute } = program.benchmark;
  return {
    segments: [
      {
        ...timedSegment('benchmark', durationMs),
        strokesPerMinute,
        strokeRateRange: { low: strokesPerMinute, high: strokesPerMinute },
      },
    ],
    getSeatedHoldMs: DEFAULT_GET_SEATED_HOLD_MS,
    coachingMode,
  };
}
