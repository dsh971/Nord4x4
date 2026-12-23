/** A local calendar day as `YYYY-MM-DD`, the way rows store it (R62). */
export type LocalDay = string;

/** The device's local calendar day of a wall-clock time (R62). */
export function localDayOf(wallMs: number): LocalDay {
  const date = new Date(wallMs);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
