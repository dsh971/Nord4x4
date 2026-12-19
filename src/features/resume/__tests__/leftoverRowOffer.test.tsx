import { fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';

import { SLICE_PLAN } from '../../../content/slicePlan';

import type { Database } from '../../../services/db/database';
import { useDatabaseMigrations } from '../../../services/db/client';
import {
  readCheckpoint,
  saveCheckpoint,
} from '../../../services/db/repositories/checkpointRepository';
import { readRows } from '../../../services/db/repositories/rowRepository';
import { startVoyage } from '../../../services/db/repositories/voyageRepository';
import { checkpoint } from '../../../services/db/schema';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { LeftoverRowOffer } from '../LeftoverRowOffer';
import { MINUTE } from '../../../domain/time';

// expo-sqlite is native, so the offer reads better-sqlite3 with the same migrations.
let mockDatabase: Database;
let connection: Awaited<ReturnType<typeof openTestDatabase>>['connection'];
jest.mock('../../../services/db/client', () => ({
  getDatabase: () => mockDatabase,
  useDatabaseMigrations: jest.fn(() => ({ kind: 'ready' })),
}));
// The screen is always focused here: the effect runs as a plain one.
jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => mockUseEffect(effect, [effect]),
}));
const mockedMigrations = jest.mocked(useDatabaseMigrations);

function leaveRow(sessionMs: number): number {
  const voyageId = startVoyage(mockDatabase, 1_765_000_000_000);
  saveCheckpoint(mockDatabase, voyageId, {
    row: { kind: 'voyage', sessionIndex: 0 },
    startedAtMs: 1_765_800_000_000,
    checkpoint: {
      version: 1,
      phase: 'rowing',
      sessionMs,
      emittedThroughMs: sessionMs,
      savedAtWallMs: 1_765_800_000_000 + sessionMs,
    },
  });
  return voyageId;
}

async function renderOffer(onPickUp = jest.fn()) {
  await render(<LeftoverRowOffer path="fourByFour" plan={SLICE_PLAN} onPickUp={onPickUp} />);
  return onPickUp;
}

describe('the offer of an unfinished row at launch (U8)', () => {
  beforeEach(async () => {
    ({ db: mockDatabase, connection } = await openTestDatabase());
  });

  afterEach(() => {
    mockedMigrations.mockReturnValue({ kind: 'ready' });
  });

  it('shows nothing when no row was left', async () => {
    await renderOffer();
    expect(screen.queryByText('Unfinished row')).toBeNull();
  });

  it('offers the row with the time rowed, and picks it up', async () => {
    leaveRow(12 * MINUTE + 34_500);
    const onPickUp = await renderOffer();

    expect(screen.getByText('12:34 rowed, as of its last save.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Pick up the row'));
    await fireEvent.press(screen.getByText('Pick up the row'));
    expect(onPickUp).toHaveBeenCalledTimes(1);
  });

  it('saves the row as Partly rowed and takes the offer away', async () => {
    const voyageId = leaveRow(12 * MINUTE);
    await renderOffer();

    await fireEvent.press(screen.getByText('Save as Partly rowed'));
    expect(screen.queryByText('Unfinished row')).toBeNull();
    expect(readRows(mockDatabase, voyageId)).toEqual([
      expect.objectContaining({ outcome: 'partlyRowed', rowedMs: 12 * MINUTE }),
    ]);
    expect(readCheckpoint(mockDatabase)).toBeNull();
  });

  it('shows a checkpoint it cannot read, and discards it when asked', async () => {
    leaveRow(12 * MINUTE);
    mockDatabase.update(checkpoint).set({ checkpointJson: 'not json' }).run();
    await renderOffer();

    expect(screen.getByText("An unfinished row couldn't be read")).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Discard it'));
    expect(screen.queryByText("An unfinished row couldn't be read")).toBeNull();
    expect(mockDatabase.select().from(checkpoint).all()).toEqual([]);
  });

  it('offers a row its plan cannot pick up only as Partly rowed, or to discard', async () => {
    const voyageId = leaveRow(99 * MINUTE);
    await renderOffer();

    expect(screen.getByText("An unfinished row can't be picked up")).toBeOnTheScreen();
    expect(screen.queryByText('Pick up the row')).toBeNull();
    await fireEvent.press(screen.getByText('Save as Partly rowed'));
    expect(readRows(mockDatabase, voyageId)).toEqual([
      expect.objectContaining({ outcome: 'partlyRowed', rowedMs: 99 * MINUTE }),
    ]);
  });

  it('keeps showing which action failed when the database then fails to read', async () => {
    leaveRow(12 * MINUTE);
    await renderOffer();
    connection.exec('ALTER TABLE checkpoint RENAME TO checkpoint_away');

    await fireEvent.press(screen.getByText('Save as Partly rowed'));
    expect(screen.getByText("The app's data couldn't be read")).toBeOnTheScreen();
    expect(screen.getByText(/^Saving it failed: /)).toBeOnTheScreen();
  });

  it("offers to try again, never to discard, when the database can't say", async () => {
    leaveRow(12 * MINUTE);
    connection.exec('ALTER TABLE checkpoint RENAME TO checkpoint_away');
    await renderOffer();

    expect(screen.getByText("The app's data couldn't be read")).toBeOnTheScreen();
    expect(screen.getByText(/no such table/)).toBeOnTheScreen();
    expect(screen.queryByText('Discard it')).toBeNull();

    connection.exec('ALTER TABLE checkpoint_away RENAME TO checkpoint');
    await fireEvent.press(screen.getByText('Try again'));
    expect(screen.getByText('Unfinished row')).toBeOnTheScreen();
  });

  it("says so when the app's data can't be opened", async () => {
    mockedMigrations.mockReturnValue({ kind: 'failed', error: new Error('disk I/O error') });
    await renderOffer();

    expect(screen.getByText("The app's data couldn't be opened")).toBeOnTheScreen();
    expect(screen.getByText('disk I/O error')).toBeOnTheScreen();
  });
});
