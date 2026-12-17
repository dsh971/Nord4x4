import { Redirect } from 'expo-router';

import type * as DatabaseCheck from '../../src/dev/database/DatabaseCheckScreen';

/** Dev-only route: checks the phone's database (U8). A release build sends it home. */
export default function DatabaseCheckRoute() {
  if (__DEV__) {
    // Loaded only here, so release builds, where this branch folds away, leave the check out
    // (e2e/check-release.sh), as /dev/rowing does with its states.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would always ship it
    const check = require('../../src/dev/database/DatabaseCheckScreen') as typeof DatabaseCheck;
    return <check.DatabaseCheckScreen />;
  }
  return <Redirect href="/" />;
}
