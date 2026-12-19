import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { SLICE_PLAN } from '../../src/content/slicePlan';
import { Text } from '../../src/design/components/Text';
import { colors, space } from '../../src/design/tokens';
import { FAKE_MAX_HEART_RATE, fakeHeartRate } from '../../src/dev/fakeHeartTrace';
import { chooseSlicePace, planAtSpeed } from '../../src/dev/slicePace';
import { NEW_SLICE_ROW, resumedSliceRow } from '../../src/dev/sliceRecording';
import { isTestMode } from '../../src/dev/testMode';
import { systemClock } from '../../src/domain/session/clock';
import { RowingScreen } from '../../src/features/rowing/RowingScreen';
import { describeMisfit, readLeftover, type Leftover } from '../../src/features/resume/leftoverRow';
import { getDatabase, useDatabaseMigrations } from '../../src/services/db/client';

/**
 * Dev-only route: row the slice (U7). `?heart=fake` rows it coached by heart rate against a pretend
 * strap, to try the zone chip and the ease-off on the phone. `?speed=10`, in test mode only, rows it
 * 10× faster and silent, with Get seated at its real length, for the walkthrough (G7a). A real-time
 * row is saved as it goes (M2a′); `?resume=1` picks up the row a killed app left. A release build
 * sends it home.
 */
export default function SliceRoute() {
  const { heart, speed, resume } = useLocalSearchParams<{
    heart?: string;
    speed?: string;
    resume?: string;
  }>();
  // Started here so the database is open by the first checkpoint, at the end of Get seated.
  useDatabaseMigrations();
  const isFakeHeart = heart === 'fake';
  const slicePace = useMemo(() => chooseSlicePace(speed, isTestMode), [speed]);
  const speedFactor = 'speed' in slicePace ? slicePace.speed : 1;
  const plan = useMemo(
    () =>
      planAtSpeed(
        isFakeHeart ? { ...SLICE_PLAN, coachingMode: 'hr' as const } : SLICE_PLAN,
        speedFactor,
      ),
    [isFakeHeart, speedFactor],
  );
  const heartFeed = useMemo(
    () =>
      isFakeHeart
        ? { feed: fakeHeartRate(plan), maxHeartRate: FAKE_MAX_HEART_RATE, isMaxEstimated: false }
        : null,
    [isFakeHeart, plan],
  );
  if (!__DEV__) {
    return <Redirect href="/" />;
  }
  if (resume === '1') {
    return <ResumedSlice />;
  }
  if ('error' in slicePace) {
    return <SliceError message={slicePace.error} />;
  }
  // Keyed on the params, so opening the route again with others starts a fresh row on the new pace.
  return (
    <RowingScreen
      key={`${speed ?? 'real-time'}·${heart ?? 'no-heart'}`}
      plan={plan}
      heartFeed={heartFeed}
      pace={slicePace.pace}
      // The sped-up pace keeps a fake clock, which the wall-clock checkpoint can't follow.
      recording={speedFactor === 1 ? NEW_SLICE_ROW : null}
      onDone={() => router.back()}
    />
  );
}

/** The slice picked up from the checkpoint a killed app left, at real time with no strap. */
function ResumedSlice() {
  const migrations = useDatabaseMigrations();
  // Read once: the row then saves over this checkpoint as it goes.
  const leftover = useMemo(
    (): Leftover | null =>
      migrations.kind === 'ready' ? readLeftover(getDatabase(), SLICE_PLAN) : null,
    [migrations.kind],
  );

  if (migrations.kind === 'failed') {
    return (
      <SliceError message={`The app's data couldn't be opened: ${migrations.error.message}`} />
    );
  }
  if (leftover === null) return null;
  if (leftover.kind === 'none') {
    return <SliceError message="There is no unfinished row to pick up" />;
  }
  if (leftover.kind === 'misfit') {
    return (
      <SliceError
        message={`The unfinished row can't be picked up. ${describeMisfit(leftover.misfit)}`}
      />
    );
  }
  if (leftover.kind === 'unreadable') {
    return <SliceError message={`The unfinished row couldn't be read: ${leftover.message}`} />;
  }
  if (leftover.kind === 'failed') {
    return <SliceError message={`The app's data couldn't be read: ${leftover.message}`} />;
  }
  return (
    <RowingScreen
      plan={SLICE_PLAN}
      heartFeed={null}
      pace={{ clock: systemClock, isSoundOn: true }}
      recording={resumedSliceRow(leftover.saved)}
      onDone={() => router.back()}
    />
  );
}

function SliceError({ message }: { message: string }) {
  return (
    <View style={styles.error}>
      <Text>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', padding: space.lg, backgroundColor: colors.paper },
});
