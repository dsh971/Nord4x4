import { EASY_ROW_LENGTHS } from '../profile/profile';
import { MINUTE } from '../time';
import type { Program, VoyageWeek } from './voyage';

/** The least full-stroke rowing a technique row keeps after its drills, at the shortest easy length. */
const MIN_TECHNIQUE_FULL_STROKES_MS = MINUTE;

/**
 * Throws if a program's data breaks the voyage's rules: weeks numbered 1 up, one hard session a week,
 * no two hard sessions next to each other, a long row only from week 2 and at most one a week, the
 * benchmark only in the first and last weeks, and easy rows that fit every easy-row length.
 */
export function validateProgram(program: Program): void {
  const { weeks } = program;
  if (weeks.length === 0) throw new Error(`${name(program)} has no weeks`);
  weeks.forEach((week, index) => validateWeek(program, week, index + 1, weeks.length));

  const rows = weeks.flatMap((week) => week.rows);
  rows.forEach((row, index) => {
    if (row === 'hard' && rows[index - 1] === 'hard') {
      throw new Error(`${name(program)} puts two hard sessions next to each other`);
    }
  });

  const { easyRows, longRow, shortOnTimePushMs, benchmark } = program;
  easyRows.ladder.forEach((step) => {
    const { low, high } = step.strokeRateRange;
    if (!(step.share > 0) || !(low <= step.strokesPerMinute && step.strokesPerMinute <= high)) {
      throw new Error(
        `${name(program)} has a ladder step at ${step.strokesPerMinute} spm that can't be rowed`,
      );
    }
  });
  const shortestMs = Math.min(...EASY_ROW_LENGTHS) * MINUTE;
  const drillsMs = easyRows.techniqueDrills.reduce((sum, drill) => sum + drill.durationMs, 0);
  if (shortestMs - easyRows.techniqueWarmUpMs - drillsMs < MIN_TECHNIQUE_FULL_STROKES_MS) {
    throw new Error(
      `${name(program)}'s technique drills don't leave a minute of full strokes in a ${shortestMs / MINUTE}-minute row`,
    );
  }
  if (!(longRow.multiplier > 0) || !(longRow.roundToMinutes > 0)) {
    throw new Error(`${name(program)} has a long row that can't be worked out`);
  }
  if (
    !(shortOnTimePushMs > 0) ||
    !(benchmark.durationMs > 0) ||
    !(benchmark.strokesPerMinute > 0)
  ) {
    throw new Error(
      `${name(program)} has a short-on-time push or benchmark with no length or rate`,
    );
  }
}

function validateWeek(
  program: Program,
  week: VoyageWeek,
  expectedNumber: number,
  weekCount: number,
): void {
  const where = `${name(program)} week ${week.week}`;
  if (week.week !== expectedNumber) {
    throw new Error(`${name(program)} numbers week ${expectedNumber} as ${week.week}`);
  }
  const count = (row: VoyageWeek['rows'][number]) => week.rows.filter((r) => r === row).length;
  if (count('hard') !== 1)
    throw new Error(`${where} needs one hard session; it has ${count('hard')}`);
  if (count('long') > (week.week === 1 ? 0 : 1)) {
    throw new Error(`${where} has a long row it can't have: only one a week, from week 2`);
  }
  if (count('benchmark') > 0 && week.week !== 1 && week.week !== weekCount) {
    throw new Error(`${where} has a benchmark row; only the first and last weeks do`);
  }
  const { pushCount, pushMs, restMs } = week.hard;
  if (!(Number.isInteger(pushCount) && pushCount > 0) || !(pushMs > 0) || !(restMs > 0)) {
    throw new Error(`${where}'s hard session has no pushes, or a push or rest with no length`);
  }
}

function name(program: Program): string {
  return `Program ${program.id} v${program.version}`;
}
