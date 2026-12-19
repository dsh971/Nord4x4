import { Link, router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { SLICE_PLAN } from '../src/content/slicePlan';
import { SLICE_PATH } from '../src/dev/sliceRecording';
import { isTestMode } from '../src/dev/testMode';
import { LeftoverRowOffer } from '../src/features/resume/LeftoverRowOffer';

/**
 * Launch screen until the home route (U14) exists. In dev builds: the offer of a row a killed app left
 * (U8), test mode, and the dev links. Only the slice saves rows until U14, and a release build can't
 * open it, so a release build offers nothing to pick up.
 */
export default function Index() {
  return (
    <View style={styles.screen}>
      {__DEV__ ? (
        <LeftoverRowOffer
          path={SLICE_PATH}
          plan={SLICE_PLAN}
          onPickUp={() => router.push('/session/slice?resume=1')}
        />
      ) : null}
      <Text style={styles.title}>Nor4x4</Text>
      {__DEV__ && isTestMode ? <Text style={styles.note}>Test mode</Text> : null}
      {__DEV__ ? (
        <>
          <Link href="/session/slice" style={styles.link}>
            Row the slice
          </Link>
          <Link href="/session/slice?heart=fake" style={styles.link}>
            Row the slice · fake heart rate
          </Link>
          <Link href="/dev/spike" style={styles.link}>
            Native spike
          </Link>
          <Link href="/dev/gallery" style={styles.link}>
            Components gallery
          </Link>
          <Link href="/dev/audio" style={styles.link}>
            Audio check
          </Link>
          <Link href="/dev/rowing" style={styles.link}>
            Rowing overlays
          </Link>
          <Link href="/dev/db" style={styles.link}>
            Database check
          </Link>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { fontSize: 34, color: '#1C1B1A' },
  note: { fontSize: 13, color: '#6E6962' },
  link: {
    marginTop: 24,
    padding: 12,
    fontSize: 15,
    color: '#1C1B1A',
    textDecorationLine: 'underline',
  },
});
