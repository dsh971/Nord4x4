/** How a row ended: rowed to the end, or stopped early (R54). */
export const ROW_OUTCOMES = ['completed', 'partlyRowed'] as const;
export type RowOutcome = (typeof ROW_OUTCOMES)[number];
