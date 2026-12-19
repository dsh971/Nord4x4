import { useEffect, useState } from 'react';

import type { DatabaseHandle } from './databaseHandle';

/** Where the app's database is: still opening, ready to read, or failed with the error that stopped it. */
export type DatabaseState =
  | { readonly kind: 'preparing' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'failed'; readonly error: Error };

const PREPARING: DatabaseState = { kind: 'preparing' };
const READY: DatabaseState = { kind: 'ready' };

/** Prepares `handle` and tracks its state; a mount after a failure retries. */
export function useDatabaseState(handle: DatabaseHandle): DatabaseState {
  const [state, setState] = useState(() => (handle.isReady() ? READY : PREPARING));
  useEffect(() => {
    let isCurrent = true;
    // Asked even when the handle is ready: another screen's attempt may have finished since this one
    // rendered, and `prepare` answers at once when it has.
    handle.prepare().then(
      () => {
        if (isCurrent) setState(READY);
      },
      (error: unknown) => {
        if (isCurrent) {
          setState({
            kind: 'failed',
            error: error instanceof Error ? error : new Error(String(error)),
          });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [handle]);
  return state;
}
