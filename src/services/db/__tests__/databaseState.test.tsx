import { renderHook, waitFor } from '@testing-library/react-native';

import type { Database } from '../database';
import type { DatabaseHandle } from '../databaseHandle';
import { useDatabaseState } from '../databaseState';

const DB = {} as Database;

function handleWith(overrides: Partial<DatabaseHandle>): DatabaseHandle {
  return {
    get: () => DB,
    isReady: () => false,
    prepare: () => Promise.resolve(DB),
    ...overrides,
  };
}

describe('useDatabaseState', () => {
  it('turns ready once the handle has prepared', async () => {
    const handle = handleWith({});
    const hook = await renderHook(() => useDatabaseState(handle));
    await waitFor(() => expect(hook.result.current).toEqual({ kind: 'ready' }));
  });

  it("turns ready when another screen's attempt finished between this one's render and its effect", async () => {
    // Not ready when the screen first renders, ready by the time its effect asks.
    const isReady = jest.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const handle = handleWith({ isReady });
    const hook = await renderHook(() => useDatabaseState(handle));
    await waitFor(() => expect(hook.result.current).toEqual({ kind: 'ready' }));
  });

  it('reports the error that stopped the database opening', async () => {
    const error = new Error('disk I/O error');
    const handle = handleWith({ prepare: () => Promise.reject(error) });
    const hook = await renderHook(() => useDatabaseState(handle));
    await waitFor(() => expect(hook.result.current).toEqual({ kind: 'failed', error }));
  });
});
