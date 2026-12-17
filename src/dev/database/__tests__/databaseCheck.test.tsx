import { render, screen } from '@testing-library/react-native';

import { useDatabaseMigrations } from '../../../services/db/client';
import type { Database } from '../../../services/db/database';
import { readCheckpoint } from '../../../services/db/repositories/checkpointRepository';
import { readProfile } from '../../../services/db/repositories/profileRepository';
import { readCurrentVoyageId } from '../../../services/db/repositories/voyageRepository';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { DatabaseCheckScreen } from '../DatabaseCheckScreen';

// expo-sqlite is native, so the check runs on better-sqlite3 with the same migrations.
let mockDatabase: Database;
jest.mock('../../../services/db/client', () => ({
  getDatabase: () => mockDatabase,
  useDatabaseMigrations: jest.fn(() => ({ success: true })),
}));
const mockedMigrations = jest.mocked(useDatabaseMigrations);

describe('the database check (U8)', () => {
  beforeEach(async () => {
    mockDatabase = (await openTestDatabase()).db;
  });

  afterEach(() => {
    mockedMigrations.mockReturnValue({ success: true });
  });

  it('reports the database OK once every repository round-trips, leaving nothing saved', async () => {
    await render(<DatabaseCheckScreen />);

    expect(await screen.findByText('Database OK')).toBeOnTheScreen();
    expect(readProfile(mockDatabase)).toBeNull();
    expect(readCheckpoint(mockDatabase)).toBeNull();
    expect(readCurrentVoyageId(mockDatabase)).toBeNull();
  });

  it('says so when the migrations fail, with their error', async () => {
    mockedMigrations.mockReturnValue({ success: false, error: new Error('disk I/O error') });
    await render(<DatabaseCheckScreen />);

    expect(await screen.findByText('The database check failed')).toBeOnTheScreen();
    expect(screen.getByTestId('database-check-error')).toHaveTextContent(
      'Migrations failed: disk I/O error',
    );
  });
});
