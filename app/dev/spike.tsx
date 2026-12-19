import { Redirect } from 'expo-router';

import type * as Spike from '../../src/dev/spike/SpikeScreen';

/** Dev-only route for the U4a native spike; a release build sends it home. */
export default function SpikeRoute() {
  if (__DEV__) {
    // Loaded only here, so release builds, where this branch folds away, leave the spike out
    // (e2e/check-release.sh).
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would always ship it
    const screen = require('../../src/dev/spike/SpikeScreen') as typeof Spike;
    return <screen.SpikeScreen />;
  }
  return <Redirect href="/" />;
}
