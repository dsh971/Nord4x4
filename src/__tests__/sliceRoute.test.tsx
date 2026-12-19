import { render, screen } from '@testing-library/react-native';

import SliceRoute from '../../app/session/slice';
import { NEW_SLICE_ROW } from '../dev/sliceRecording';
import type { RowRecording } from '../features/rowing/rowRecorder';
import type { Database } from '../services/db/database';
import { saveCheckpoint } from '../services/db/repositories/checkpointRepository';
import { startVoyage } from '../services/db/repositories/voyageRepository';
import { checkpoint } from '../services/db/schema';
import { openTestDatabase } from '../services/db/testing/openTestDatabase';

let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  Redirect: () => null,
  router: { back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../dev/testMode', () => ({ isTestMode: true }));
// expo-sqlite is native, so the route reads better-sqlite3 with the same migrations.
let mockDatabase: Database;
jest.mock('../services/db/client', () => ({
  getDatabase: () => mockDatabase,
  useDatabaseMigrations: () => ({ kind: 'ready' }),
}));
// The rowing screen has its own tests; here it only shows how the route set its row up.
const mockRowedWith = jest.fn<void, [RowRecording | null]>();
jest.mock('../features/rowing/RowingScreen', () => ({
  RowingScreen: ({ recording }: { recording: RowRecording | null }) => {
    mockRowedWith(recording);
    return null;
  },
}));

function lastRecording(): RowRecording | null | undefined {
  return mockRowedWith.mock.calls.at(-1)?.[0];
}

describe('the slice route saving its rows (M2a′)', () => {
  beforeEach(async () => {
    mockParams = {};
    mockRowedWith.mockClear();
    mockDatabase = (await openTestDatabase()).db;
  });

  it('saves a real-time row into the dev voyage', async () => {
    await render(<SliceRoute />);
    expect(lastRecording()).toBe(NEW_SLICE_ROW);
  });

  it('saves nothing at the sped-up test pace, whose fake clock a checkpoint cannot follow', async () => {
    mockParams = { speed: '10' };
    await render(<SliceRoute />);
    expect(mockRowedWith).toHaveBeenCalled();
    expect(lastRecording()).toBeNull();
  });

  it('picks up the row a killed app left, from its checkpoint', async () => {
    const voyageId = startVoyage(mockDatabase, 1_765_000_000_000);
    const left = {
      row: { kind: 'voyage', sessionIndex: 0 },
      startedAtMs: 1_765_800_000_000,
      checkpoint: {
        version: 1,
        phase: 'paused',
        pauseReason: 'longPress',
        sessionMs: 90_000,
        emittedThroughMs: 90_000,
        savedAtWallMs: 1_765_800_090_000,
      },
    } as const;
    saveCheckpoint(mockDatabase, voyageId, left);
    mockParams = { resume: '1' };
    await render(<SliceRoute />);

    expect(lastRecording()).toEqual({
      kind: 'resumed',
      saved: { ...left, voyageId },
      path: 'fourByFour',
    });
  });

  it('reports a checkpoint past the end of the slice, rather than crashing on it', async () => {
    const voyageId = startVoyage(mockDatabase, 1_765_000_000_000);
    saveCheckpoint(mockDatabase, voyageId, {
      row: { kind: 'voyage', sessionIndex: 0 },
      startedAtMs: 1_765_800_000_000,
      checkpoint: {
        version: 1,
        phase: 'paused',
        pauseReason: 'longPress',
        sessionMs: 99 * 60_000,
        emittedThroughMs: 0,
        savedAtWallMs: 1_765_800_000_000,
      },
    });
    mockParams = { resume: '1' };
    mockRowedWith.mockClear();
    await render(<SliceRoute />);

    expect(
      screen.getByText(
        /The unfinished row can't be picked up: It runs past the plan's end, at 5940000 ms/,
      ),
    ).toBeOnTheScreen();
    expect(mockRowedWith).not.toHaveBeenCalled();
  });

  it('says so when there is no row to pick up, or it cannot be read', async () => {
    mockParams = { resume: '1' };
    await render(<SliceRoute />);
    expect(screen.getByText('There is no unfinished row to pick up')).toBeOnTheScreen();

    startVoyage(mockDatabase, 1_765_000_000_000);
    mockDatabase
      .insert(checkpoint)
      .values({
        id: 1,
        voyageId: 1,
        kind: 'free',
        sessionIndex: null,
        casualEffort: null,
        casualLength: null,
        startedAtMs: 1,
        checkpointJson: 'not json',
      })
      .run();
    await render(<SliceRoute />);
    expect(screen.getByText(/^The unfinished row couldn't be read: /)).toBeOnTheScreen();
    expect(mockRowedWith).not.toHaveBeenCalled();
  });
});
