/** The device's local calendar day of a wall-clock time, as `YYYY-MM-DD` (R62). */
export function localDayOf(wallMs: number): string {
  const date = new Date(wallMs);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}
