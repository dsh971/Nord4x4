import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { useEffect as mockUseEffect } from 'react';

import { SLICE_PLAN } from '../../../content/slicePlan';

import type { Database } from '../../../services/db/database';
import { useDatabaseMigrations } from '../../../services/db/client';
import {
  readCheckpoint,
  saveCheckpoint,
} from '../../../services/db/repositories/checkpointRepository';
import { readRows, saveRow } from '../../../services/db/repositories/rowRepository';
import { startVoyage } from '../../../services/db/repositories/voyageRepository';
import { checkpoint } from '../../../services/db/schema';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { LeftoverRowOffer } from '../LeftoverRowOffer';
import { MINUTE, SECOND } from '../../../domain/time';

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

const STARTED_AT_MS = 1_765_800_000_000;

function leaveRow(sessionMs: number, phase: 'rowing' | 'paused' = 'rowing'): number {
  const voyageId = startVoyage(mockDatabase, 1_765_000_000_000);
  const times = {
    version: 1,
    sessionMs,
    emittedThroughMs: sessionMs,
    savedAtWallMs: STARTED_AT_MS + sessionMs,
  } as const;
  saveCheckpoint(mockDatabase, voyageId, {
    row: { kind: 'voyage', sessionIndex: 0 },
    startedAtMs: STARTED_AT_MS,
    checkpoint:
      phase === 'paused'
        ? { ...times, phase: 'paused', pauseReason: 'longPress' }
        : { ...times, phase: 'rowing' },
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

  it('offers the row with the time rowed and how long ago, says the time since counts, and picks it up', async () => {
    leaveRow(12 * MINUTE + 34_500);
    jest.spyOn(Date, 'now').mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 34_500 + 3 * MINUTE);
    const onPickUp = await renderOffer();

    expect(
      screen.getByText(
        '12:34 rowed as of its last save, 3 min ago. Picking it up counts the time since as rowed. Ending it saves 12:34.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Pick up the row'));
    await fireEvent.press(screen.getByText('Pick up the row'));
    expect(onPickUp).toHaveBeenCalledTimes(1);
  });

  it('offers the latest unfinished row when a newer row replaced an older one', async () => {
    leaveRow(5 * MINUTE);
    leaveRow(12 * MINUTE);
    await renderOffer();

    expect(screen.getByText(/^12:00 rowed as of its last save/)).toBeOnTheScreen();
  });

  it('offers nothing once the row was ended and saved', async () => {
    const voyageId = leaveRow(12 * MINUTE);
    saveRow(mockDatabase, voyageId, {
      row: { kind: 'voyage', sessionIndex: 0 },
      path: 'fourByFour',
      startedAtMs: STARTED_AT_MS,
      day: '2025-12-15',
      plannedMs: 30 * MINUTE,
      rowedMs: 12 * MINUTE,
      outcome: 'partlyRowed',
      enjoyment: null,
      distanceMetres: null,
      heartRateSamples: [],
    });
    await renderOffer();

    expect(screen.queryByText('Unfinished row')).toBeNull();
  });

  it('says picking up a row left longer than the rest of its plan ends it as rowed to the end', async () => {
    leaveRow(12 * MINUTE + 34_500);
    jest.spyOn(Date, 'now').mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 34_500 + 65 * MINUTE);
    await renderOffer();

    expect(
      screen.getByText(
        '12:34 rowed as of its last save, 1 h 5 min ago. Picking it up counts the time since as rowed, so it ends as rowed to the end (30:00). Ending it saves 12:34.',
      ),
    ).toBeOnTheScreen();
  });

  it('says a paused row comes back paused where it stopped', async () => {
    leaveRow(12 * MINUTE, 'paused');
    await renderOffer();

    expect(
      screen.getByText(
        'Paused at 12:00. Picking it up brings it back paused there. Ending it saves 12:00.',
      ),
    ).toBeOnTheScreen();
  });

  it('keeps how long ago current when the app comes back to the front', async () => {
    let onAppStateChange: (state: AppStateStatus) => void = () => {};
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      onAppStateChange = listener;
      return { remove: jest.fn() };
    });
    const now = jest.spyOn(Date, 'now');
    leaveRow(12 * MINUTE);
    now.mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 3 * MINUTE);
    await renderOffer();
    expect(
      screen.getByText(/, 3 min ago\. Picking it up counts the time since as rowed\./),
    ).toBeOnTheScreen();

    now.mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 65 * MINUTE);
    await act(() => onAppStateChange('active'));
    expect(
      screen.getByText(/, 1 h 5 min ago\. .* ends as rowed to the end \(30:00\)/),
    ).toBeOnTheScreen();
  });

  it('says the row ends as soon as the plan end passes, between two minutes', async () => {
    jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask', 'setImmediate'] });
    try {
      const now = jest.spyOn(Date, 'now');
      leaveRow(12 * MINUTE);
      const endsFrom = STARTED_AT_MS + 30 * MINUTE;
      now.mockReturnValue(endsFrom - 30 * SECOND);
      await renderOffer();
      expect(screen.queryByText(/rowed to the end/)).toBeNull();

      now.mockReturnValue(endsFrom);
      await act(() => jest.advanceTimersByTime(30 * SECOND));
      expect(screen.getByText(/ends as rowed to the end \(30:00\)/)).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('runs no clock when nothing on screen can change', async () => {
    const addListener = jest.spyOn(AppState, 'addEventListener');
    const setTimer = jest.spyOn(global, 'setTimeout');
    await renderOffer();
    leaveRow(12 * MINUTE, 'paused');
    await renderOffer();

    expect(screen.getByText(/^Paused at 12:00/)).toBeOnTheScreen();
    expect(addListener).not.toHaveBeenCalled();
    expect(setTimer).not.toHaveBeenCalledWith(expect.any(Function), expect.any(Number));
  });

  it('keeps how long ago current, a minute at a time, while the card is up', async () => {
    jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'queueMicrotask', 'setImmediate'] });
    try {
      const now = jest.spyOn(Date, 'now');
      leaveRow(12 * MINUTE);
      now.mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 3 * MINUTE);
      await renderOffer();

      now.mockReturnValue(STARTED_AT_MS + 12 * MINUTE + 4 * MINUTE);
      await act(() => jest.advanceTimersByTime(MINUTE));
      expect(screen.getByText(/, 4 min ago\./)).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it('ends the row as Partly rowed without picking it up, and takes the offer away', async () => {
    const voyageId = leaveRow(12 * MINUTE);
    const onPickUp = await renderOffer();

    await fireEvent.press(screen.getByText('End the row'));
    expect(onPickUp).not.toHaveBeenCalled();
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
    expect(
      screen.getByText(
        '99:00 rowed, as of its last save. It runs past the end of its row: 99:00 of 30:00. Ending it saves 99:00.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Pick up the row')).toBeNull();
    await fireEvent.press(screen.getByText('End the row'));
    expect(readRows(mockDatabase, voyageId)).toEqual([
      expect.objectContaining({ outcome: 'partlyRowed', rowedMs: 99 * MINUTE }),
    ]);
  });

  it('keeps showing which action failed when the database then fails to read', async () => {
    leaveRow(12 * MINUTE);
    await renderOffer();
    connection.exec('ALTER TABLE checkpoint RENAME TO checkpoint_away');

    await fireEvent.press(screen.getByText('End the row'));
    expect(screen.getByText("The app's data couldn't be read")).toBeOnTheScreen();
    expect(screen.getByText(/^Ending it failed: /)).toBeOnTheScreen();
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
