import { render, screen } from '@testing-library/react-native';

import { SLICE_PLAN } from '../../../content/slicePlan';
import { MINUTE } from '../../../dev/rowingStates/sliceMoments';
import { ManualClock } from '../../../domain/session/clock';
import type { Database } from '../../../services/db/database';
import { startVoyage } from '../../../services/db/repositories/voyageRepository';
import { openTestDatabase } from '../../../services/db/testing/openTestDatabase';
import { RowingScreen } from '../RowingScreen';

// The scene runs natively (Skia, Reanimated); here it only has to stand behind the pause sheet.
jest.mock('../InkScene', () => ({ InkScene: () => null }));
jest.mock('@shopify/react-native-skia', () => ({ vec: (x: number, y: number) => ({ x, y }) }));
jest.mock('../../../services/audio/audioEngine', () => ({ AudioEngine: { load: jest.fn() } }));
jest.mock('../../../services/notifications/warningNotifications', () => ({
  askForWarningPermission: () => Promise.resolve(),
  scheduleWarnings: () => Promise.resolve(),
  clearWarnings: () => Promise.resolve(),
}));
// expo-sqlite is native, so the resumed row saves to better-sqlite3 with the same migrations.
let mockDatabase: Database;
jest.mock('../../../services/db/client', () => ({ getDatabase: () => mockDatabase }));

describe('the rowing screen picking up a killed row (U8)', () => {
  it('shows the pause sheet for the reason the row paused before the kill', async () => {
    mockDatabase = (await openTestDatabase()).db;
    const voyageId = startVoyage(mockDatabase, 1_765_000_000_000);
    await render(
      <RowingScreen
        plan={SLICE_PLAN}
        heartFeed={null}
        pace={{ clock: new ManualClock(), isSoundOn: false }}
        recording={{
          kind: 'resumed',
          path: 'fourByFour',
          saved: {
            voyageId,
            row: { kind: 'voyage', sessionIndex: 0 },
            startedAtMs: 1_765_800_000_000,
            checkpoint: {
              version: 1,
              phase: 'paused',
              pauseReason: 'interruption',
              sessionMs: 4 * MINUTE,
              emittedThroughMs: 4 * MINUTE,
              savedAtWallMs: 1_765_800_240_000,
            },
          },
        }}
        onDone={() => undefined}
      />,
    );

    expect(screen.getByText(/phone took the sound/)).toBeOnTheScreen();
    expect(screen.queryByText(/long press/)).toBeNull();
  });
});
