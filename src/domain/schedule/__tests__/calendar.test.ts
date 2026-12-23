import { localDayOf } from '../../rows/localDay';
import { addDays, daysBetween, laterDay, mondayOf, rowsInWeekOf, weekdayOf } from '../calendar';

describe('local days and calendar weeks (R48, R62)', () => {
  it('counts whole days across a month and a year', () => {
    expect(daysBetween('2026-01-30', '2026-02-02')).toBe(3);
    expect(daysBetween('2025-12-31', '2026-01-01')).toBe(1);
    expect(addDays('2026-02-27', 2)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(laterDay('2026-01-02', '2026-01-01')).toBe('2026-01-02');
  });

  it('starts each calendar week on Monday, and numbers Sunday 0', () => {
    expect(weekdayOf('2026-01-04')).toBe(0);
    expect(weekdayOf('2026-01-05')).toBe(1);
    expect(mondayOf('2026-01-04')).toBe('2025-12-29');
    expect(mondayOf('2026-01-05')).toBe('2026-01-05');
    expect(mondayOf('2026-01-10')).toBe('2026-01-05');
  });

  it('counts the rows of the calendar week holding today, from any voyage', () => {
    const rowDays = ['2026-01-04', '2026-01-05', '2026-01-05', '2026-01-11', '2026-01-12'];
    expect(rowsInWeekOf(rowDays, '2026-01-08')).toBe(3);
    expect(rowsInWeekOf(rowDays, '2026-01-12')).toBe(1);
  });

  it('puts a row started at 23:50 local time on the day it started', () => {
    expect(localDayOf(new Date(2026, 0, 7, 23, 50).getTime())).toBe('2026-01-07');
  });

  it('refuses a day that isn’t YYYY-MM-DD, or isn’t on the calendar', () => {
    expect(() => daysBetween('7 Jan', '2026-01-07')).toThrow('"7 Jan" isn\'t a day as YYYY-MM-DD');
    expect(() => addDays('2026-02-31', 1)).toThrow('"2026-02-31" isn\'t a day on the calendar');
  });
});
