import { Redirect } from 'expo-router';

import type * as Gallery from '../../src/dev/gallery/GalleryScreen';

/** Dev-only route for the U5 components gallery; a release build sends it home. */
export default function GalleryRoute() {
  if (__DEV__) {
    // Loaded only here, so release builds, where this branch folds away, leave the gallery out
    // (e2e/check-release.sh).
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- an import would always ship it
    const screen = require('../../src/dev/gallery/GalleryScreen') as typeof Gallery;
    return <screen.GalleryScreen />;
  }
  return <Redirect href="/" />;
}
