import { Redirect } from 'expo-router';

import type * as AudioCheck from '../../src/dev/audioCheck/AudioCheckScreen';

/** Dev-only route for G2's audio check on the phone; a release build sends it home. */
export default function AudioCheckRoute() {
  if (__DEV__) {
    // Loaded only here, so release builds, where this branch folds away, leave the audio check out
    // (e2e/check-release.sh).
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would always ship it
    const screen = require('../../src/dev/audioCheck/AudioCheckScreen') as typeof AudioCheck;
    return <screen.AudioCheckScreen />;
  }
  return <Redirect href="/" />;
}
