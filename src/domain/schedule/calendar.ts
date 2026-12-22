import { WEEKDAYS, type Weekday } from '../profile/profile';
import type { LocalDay } from '../rows/localDay';

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// Days are counted on UTC midnights, so a daylight-saving change can't make a day 23 or 25 hours.
function dayNumber(day: LocalDay): number {
  const match = DAY_PATTERN.exec(day);
  if (match === null) throw new Error(`"${day}" isn't a day as YYYY-MM-DD`);
  const [, year, month, date] = match;
  const number = Date.UTC(Number(year), Number(month) - 1, Number(date)) / DAY_MS;
  // Date.UTC rolls 31 February over into March; a day that doesn't exist is refused instead.
  if (dayOf(number) !== day) throw new Error(`"${day}" isn't a day on the calendar`);
  return number;
}

function dayOf(number: number): LocalDay {
  return new Date(number * DAY_MS).toISOString().slice(0, 10);
}

/** How many days `to` is after `from`; negative if it's before. */
export function daysBetween(from: LocalDay, to: LocalDay): number {
  return dayNumber(to) - dayNumber(from);
}

/** The day `count` days after `day`. */
export function addDays(day: LocalDay, count: number): LocalDay {
  return dayOf(dayNumber(day) + count);
}

/** The later of two days. */
export function laterDay(first: LocalDay, second: LocalDay): LocalDay {
  return daysBetween(first, second) > 0 ? second : first;
}

/** The day's weekday, 0 for Sunday. */
export function weekdayOf(day: LocalDay): Weekday {
  const weekday = WEEKDAYS[new Date(dayNumber(day) * DAY_MS).getUTCDay()];
  if (weekday === undefined) throw new Error(`"${day}" has no weekday`);
  return weekday;
}

/** The Monday that starts the calendar week holding `day` (R48, R62). */
export function mondayOf(day: LocalDay): LocalDay {
  return addDays(day, -((weekdayOf(day) + 6) % 7));
}

/** How many of the rows, by the day each started, fall in the calendar week holding `today` (R48). */
export function rowsInWeekOf(rowDays: readonly LocalDay[], today: LocalDay): number {
  const monday = mondayOf(today);
  return rowDays.filter((day) => {
    const offset = daysBetween(monday, day);
    return offset >= 0 && offset < 7;
  }).length;
}
