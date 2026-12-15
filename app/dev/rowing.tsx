import { Redirect, useLocalSearchParams } from 'expo-router';

import type * as RowingStates from '../../src/dev/rowingStates/RowingStatesScreen';

/**
 * Dev-only route for G3's rowing overlay states on the phone. `?state=<id>` opens one state held
 * still for the G7c screenshots. A release build sends it home.
 */
export default function RowingStatesRoute() {
  const { state } = useLocalSearchParams<{ state?: string }>();
  if (__DEV__) {
    // Loaded only here, so release builds, where this branch folds away, leave the states and capture
    // mode out (e2e/check-release.sh); a top-level import would ship them behind the redirect.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would always ship it
    const screens = require('../../src/dev/rowingStates/RowingStatesScreen') as typeof RowingStates;
    return state === undefined ? (
      <screens.RowingStatesScreen />
    ) : (
      <screens.RowingStateCapture stateId={state} />
    );
  }
  return <Redirect href="/" />;
}
