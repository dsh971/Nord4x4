import { validateProgram } from './validateProgram';
import { EASY_ROW_FORMATS, type Program, type VoyageEntry } from './voyage';

/**
 * The voyage's planned sessions in order, after checking the program's data; easy rows take the
 * formats in turn across the voyage (R13).
 */
export function generateVoyage(program: Program): readonly VoyageEntry[] {
  validateProgram(program);
  let easyRowCount = 0;
  return program.weeks.flatMap(({ week, hard, rows }) =>
    rows.map((row): VoyageEntry => {
      if (row === 'hard') return { kind: 'hard', week, hard };
      if (row === 'benchmark') return { kind: 'benchmark', week };
      const format = EASY_ROW_FORMATS[easyRowCount % EASY_ROW_FORMATS.length];
      if (format === undefined) throw new Error('There are no easy-row formats to rotate');
      easyRowCount += 1;
      return { kind: 'easy', week, format, isLong: row === 'long' };
    }),
  );
}
