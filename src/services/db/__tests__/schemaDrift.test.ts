import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { MIGRATIONS_FOLDER } from '../testing/openTestDatabase';

const ROOT = path.join(__dirname, '..', '..', '..', '..');

function sqlFilesIn(folder: string): string[] {
  return readdirSync(folder).filter((name) => name.endsWith('.sql'));
}

describe('the migrations (U8)', () => {
  // The database runs the CHECKs and tables in the committed SQL, not schema.ts: a value added to a
  // domain list without `npx drizzle-kit generate` would type-check, then fail to save on the phone.
  it('match schema.ts, so generating into a copy of them writes nothing new', () => {
    const copy = mkdtempSync(path.join(tmpdir(), 'nor4x4-drift-'));
    try {
      cpSync(MIGRATIONS_FOLDER, copy, { recursive: true });
      execFileSync(
        path.join(ROOT, 'node_modules', '.bin', 'drizzle-kit'),
        [
          'generate',
          '--dialect=sqlite',
          '--driver=expo',
          '--schema=src/services/db/schema.ts',
          // drizzle-kit reads --out relative to the working directory.
          `--out=${path.relative(ROOT, copy)}`,
        ],
        { cwd: ROOT, stdio: 'pipe' },
      );
      expect(sqlFilesIn(copy)).toEqual(sqlFilesIn(MIGRATIONS_FOLDER));
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  }, 60_000);
});
