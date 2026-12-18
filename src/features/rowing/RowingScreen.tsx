import { useKeepAwake } from 'expo-keep-awake';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { segmentTimings, type SessionPlan } from '../../domain/session/sessionPlan';
import type { SessionSummary } from '../../domain/session/summary';
import { Button } from '../../design/components/Button';
import { Text } from '../../design/components/Text';
import { colors, space } from '../../design/tokens';
import { formatClock, isHardSession, progressBarsOf, summarizePlan } from './gaugeModel';
import { GetSeated } from './GetSeated';
import { InkScene } from './InkScene';
import { PauseSheet } from './PauseSheet';
import { RowingOverlay } from './RowingOverlay';
import type { HeartFeed } from './rowingSession';
import type { RowRecording } from './rowRecorder';
import { useRowingSession, type RowingPace } from './useRowingSession';

/**
 * One row, start to finish (U7): Get seated with its count-in, then the painted scene under the
 * gauge, banners and strip, long-press pause, and a plain end card until landfall arrives (U20). The
 * screen stays awake while it is open (R34). With a `recording`, the row is saved as it goes (U8).
 */
export function RowingScreen({
  plan,
  heartFeed,
  pace,
  recording = null,
  onDone,
}: {
  plan: SessionPlan;
  heartFeed: HeartFeed | null;
  pace: RowingPace;
  recording?: RowRecording | null;
  onDone: () => void;
}) {
  useKeepAwake();
  const { view, soundError, saveError, isRowUnsaved, startNow, pause, resume, endSession } =
    useRowingSession(plan, heartFeed, pace, recording);
  const timings = useMemo(() => segmentTimings(plan), [plan]);
  const bars = useMemo(() => progressBarsOf(plan), [plan]);

  const notices = <Notices messages={[soundError, saveError]} />;
  if (view.summary !== null) {
    return (
      <View style={styles.screen}>
        <SessionEnded summary={view.summary} isUnsaved={isRowUnsaved} onDone={onDone} />
        {notices}
      </View>
    );
  }
  return (
    <View style={styles.screen}>
      {view.phase === 'getSeated' ? (
        <GetSeated
          remainingMs={view.getSeatedRemainingMs}
          summary={summarizePlan(plan)}
          isHardSession={isHardSession(plan)}
          onStartNow={startNow}
        />
      ) : (
        <>
          <InkScene
            timings={timings}
            sessionMs={view.sessionMs}
            isRunning={view.phase === 'rowing'}
          />
          {view.gauge ? (
            <RowingOverlay gauge={view.gauge} bars={bars} banner={view.banner} onPause={pause} />
          ) : null}
          {view.phase === 'paused' && view.gauge ? (
            <PauseSheet
              gauge={view.gauge}
              reason={view.pauseReason ?? 'longPress'}
              onResume={resume}
              onEndSession={endSession}
            />
          ) : null}
        </>
      )}
      {notices}
    </View>
  );
}

/** Sound or saving problems, across the top: the row carries on without them (R40). */
function Notices({ messages }: { messages: readonly (string | null)[] }) {
  const shown = messages.filter((message) => message !== null);
  if (shown.length === 0) return null;
  return (
    <SafeAreaView style={styles.notice} pointerEvents="none">
      {shown.map((message) => (
        <Text key={message} variant="caption" color="textPush" style={styles.noticeText}>
          {message}
        </Text>
      ))}
    </SafeAreaView>
  );
}

/**
 * The row's end, before landfall exists (U20): how it ended, time rowed, and pushes done. While the
 * row isn't saved, it says so, and Done is named for what leaving does.
 */
function SessionEnded({
  summary,
  isUnsaved,
  onDone,
}: {
  summary: SessionSummary;
  isUnsaved: boolean;
  onDone: () => void;
}) {
  const isComplete = summary.outcome === 'completed';
  return (
    <SafeAreaView style={styles.ended}>
      <Text variant="eyebrow" color={isComplete ? 'textSteady' : 'textPush'}>
        {isComplete ? 'Row complete' : 'Partly rowed'}
      </Text>
      <Text variant="headline">{formatClock(summary.rowedMs, 'down')} rowed</Text>
      <Text variant="bodyLarge" color="textSecondary">
        {summary.pushesCompleted} of {summary.pushesPlanned} pushes
        {isComplete ? '' : ' · the ship stays put'}
      </Text>
      {isUnsaved ? (
        <Text variant="body" color="textPush" style={styles.unsaved}>
          {"This row isn't saved yet. The app keeps trying while this screen is open."}
        </Text>
      ) : null}
      <View style={styles.done}>
        {isUnsaved ? (
          <Button label="Leave without saving" variant="secondary" onPress={onDone} />
        ) : (
          <Button label="Done" onPress={onDone} />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  notice: { ...StyleSheet.absoluteFill, alignItems: 'center' },
  noticeText: { marginTop: space.xs, padding: space.xs, backgroundColor: colors.card },
  ended: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.paper,
  },
  done: { marginTop: space.md, minWidth: 200 },
  unsaved: { marginHorizontal: space.lg, textAlign: 'center' },
});
