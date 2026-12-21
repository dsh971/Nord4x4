import { eq } from 'drizzle-orm';

import {
  CASUAL_EFFORTS,
  CASUAL_LENGTHS,
  EASY_ROW_LENGTHS,
  WEEKDAYS,
  type CasualEffort,
  type CasualLength,
  type MaxHeartRate,
  type Profile,
  type Weekday,
} from '../../../domain/profile/profile';
import type { Database } from '../database';
import { profile } from '../schema';
import { oneOf, oneOfOrNull } from './values';

const PROFILE_ID = 1;

/** The saved profile, or null before onboarding saves one. */
export function readProfile(db: Database): Profile | null {
  const row = db.select().from(profile).where(eq(profile.id, PROFILE_ID)).get();
  if (row === undefined) return null;
  const maxHeartRate: MaxHeartRate =
    row.maxHeartRateSource === 'known'
      ? { source: 'known', bpm: row.maxHeartRateBpm }
      : { source: 'age', age: readAge(row.age), bpm: row.maxHeartRateBpm };
  const lastCasualLength = oneOfOrNull(row.lastCasualLength, CASUAL_LENGTHS, 'last_casual_length');
  return {
    path: row.path,
    name: row.name,
    level: row.level,
    maxHeartRate,
    takesHeartRateMedication: row.takesHeartRateMedication,
    warningAcknowledgedAtMs: row.warningAcknowledgedAtMs,
    rowingDays: readRowingDays(row.rowingDays),
    easyRowLength: oneOf(row.easyRowLength, EASY_ROW_LENGTHS, 'easy_row_length'),
    lastCasualRow: readLastCasualRow(
      oneOfOrNull(row.lastCasualEffort, CASUAL_EFFORTS, 'last_casual_effort'),
      lastCasualLength,
    ),
    soundMix: {
      sea: row.soundSea,
      drum: row.soundDrum,
      crew: row.soundCrew,
      signals: row.soundSignals,
    },
    isStrokeDemoOn: row.isStrokeDemoOn,
    getSeatedHoldMs: row.getSeatedHoldMs,
  };
}

/** Saves the profile, replacing any saved before. */
export function saveProfile(db: Database, saved: Profile): void {
  const values = {
    path: saved.path,
    name: saved.name,
    level: saved.level,
    maxHeartRateSource: saved.maxHeartRate.source,
    maxHeartRateBpm: saved.maxHeartRate.bpm,
    age: saved.maxHeartRate.source === 'age' ? saved.maxHeartRate.age : null,
    takesHeartRateMedication: saved.takesHeartRateMedication,
    warningAcknowledgedAtMs: saved.warningAcknowledgedAtMs,
    rowingDays: saved.rowingDays.reduce<number>((bits, day) => bits | (1 << day), 0),
    easyRowLength: saved.easyRowLength,
    lastCasualEffort: saved.lastCasualRow?.effort ?? null,
    lastCasualLength: saved.lastCasualRow?.length ?? null,
    soundSea: saved.soundMix.sea,
    soundDrum: saved.soundMix.drum,
    soundCrew: saved.soundMix.crew,
    soundSignals: saved.soundMix.signals,
    isStrokeDemoOn: saved.isStrokeDemoOn,
    getSeatedHoldMs: saved.getSeatedHoldMs,
  };
  db.insert(profile)
    .values({ id: PROFILE_ID, ...values })
    .onConflictDoUpdate({ target: profile.id, set: values })
    .run();
}

function readLastCasualRow(
  effort: CasualEffort | null,
  length: CasualLength | null,
): Profile['lastCasualRow'] {
  if (effort === null && length === null) return null;
  if (effort === null || length === null) {
    throw new Error('profile holds half a last casual row: an effort or a length with no other');
  }
  return { effort, length };
}

function readAge(age: number | null): number {
  if (age === null) throw new Error('profile holds an age-estimated max HR with no age');
  return age;
}

// One bit per weekday, bit 0 for Sunday; the CHECK keeps it to seven bits.
function readRowingDays(bits: number): Weekday[] {
  return WEEKDAYS.filter((day) => (bits & (1 << day)) !== 0);
}
